// SPDX-License-Identifier: AGPL-3.0-only
package it.xcenter.pilot;

import android.app.*;
import android.content.Context;
import android.graphics.Typeface;
import android.os.*;
import android.text.*;
import android.view.*;
import android.view.inputmethod.EditorInfo;
import android.widget.*;
import java.util.concurrent.*;
import java.util.function.Consumer;
import java.text.DateFormat;
import java.util.Date;
import static it.xcenter.pilot.VaultText.*;

// Private, non-exported surface. No background service, JS interface, saved
// form data or Intent extras. Use after the signed host has confirmed its
// account over a private first-party session.
final class ProtectedDeviceScreen implements Application.ActivityLifecycleCallbacks {
    private final Activity parent;
    private final AndroidVaultChannel channel;
    private final Dialog dialog;
    private final Handler main=new Handler(Looper.getMainLooper());
    private final ExecutorService queue=Executors.newSingleThreadExecutor();
    private final LinearLayout panel;
    private final ScrollView scroll;
    private final View progress;
    private final TextView message;
    private final int gap;
    private VaultHost worker; // serial queue only
    private VaultHost.Home home;
    private CancellationSignal prompt;
    private boolean closed,busy,paused;
    private EditText entry;

    static void show(Activity owner,AndroidVaultChannel channel) throws Exception {
        VaultWire.require(Looper.myLooper()==Looper.getMainLooper() && Build.VERSION.SDK_INT>=31
            && !owner.isDestroyed() && !owner.isFinishing() && owner.hasWindowFocus());
        channel.check();
        ProtectedDeviceScreen screen=new ProtectedDeviceScreen(owner,channel);
        try {screen.present();}
        catch(RuntimeException failure){screen.close();throw failure;}
    }

    private ProtectedDeviceScreen(Activity owner,AndroidVaultChannel channel){
        parent=owner;
        this.channel=channel;
        dialog=new Dialog(owner);
        dialog.requestWindowFeature(Window.FEATURE_NO_TITLE);
        Window window=dialog.getWindow();
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        window.setHideOverlayWindows(true);
        window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        Context theme=dialog.getContext();
        gap=Math.round(theme.getResources().getDisplayMetrics().density*8);
        LinearLayout shell=column(theme);
        shell.setSaveEnabled(false);
        shell.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        shell.setImportantForContentCapture(View.IMPORTANT_FOR_CONTENT_CAPTURE_NO_EXCLUDE_DESCENDANTS);
        shell.setPadding(3*gap,2*gap,3*gap,2*gap);
        LinearLayout header=new LinearLayout(theme);
        header.setGravity(Gravity.CENTER_VERTICAL);
        TextView title=label(theme,HEADING.localized(),true);
        title.setTextSize(21);
        header.addView(title,new LinearLayout.LayoutParams(0,-2,1));
        header.addView(button(theme,LOCK,android.R.drawable.ic_lock_lock,this::close));
        shell.addView(header);
        progress=new ProgressBar(theme,null,android.R.attr.progressBarStyleHorizontal);
        ((ProgressBar)progress).setIndeterminate(true);
        progress.setVisibility(View.INVISIBLE);
        shell.addView(progress,new LinearLayout.LayoutParams(-1,gap));
        message=label(theme,"",false);
        message.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        message.setVisibility(View.GONE);
        shell.addView(message);
        scroll=new ScrollView(theme);
        panel=column(theme);
        scroll.addView(panel,new ScrollView.LayoutParams(-1,-2));
        shell.addView(scroll,new LinearLayout.LayoutParams(-1,-2,1));
        dialog.setContentView(shell);
        dialog.setOnDismissListener(ignored->close());
        dialog.setCanceledOnTouchOutside(false);
    }

    private void present(){
        parent.registerActivityLifecycleCallbacks(this);
        dialog.show();
        int screen=parent.getWindowManager().getCurrentWindowMetrics().getBounds().width();
        dialog.getWindow().setLayout(Math.min(65*gap,screen-2*gap),WindowManager.LayoutParams.WRAP_CONTENT);
        main.post(this::watchSession);
        submit(true,VaultHost::open,this::overview);
    }

    private void watchSession(){
        if(!active())return;
        main.postDelayed(this::watchSession,500);
    }

    private boolean active(){
        if(closed)return false;
        try {channel.check();return true;}
        catch(VaultChannel.Expired error){close();return false;}
    }

    private void close(){
        if(closed)return;
        closed=true;
        channel.close();
        if(prompt!=null)prompt.cancel();
        main.removeCallbacksAndMessages(null);
        clear();
        home=null;
        parent.unregisterActivityLifecycleCallbacks(this);
        dialog.dismiss();
        queue.execute(()->{if(worker!=null)worker.lock();});
        queue.shutdown();
    }

    private void clear(){
        if(entry!=null)entry.getText().clear();
        entry=null;
        panel.removeAllViews();
        scroll.scrollTo(0,0);
        message.setText("");
        message.setVisibility(View.GONE);
    }

    private void busy(boolean now){
        busy=now;
        progress.setVisibility(now?View.VISIBLE:View.INVISIBLE);
        for(int i=0;i<panel.getChildCount();i++)panel.getChildAt(i).setEnabled(!now);
    }

    private void problem(VaultText text){
        if(!active())return;
        busy(false);
        message.setText(text.localized());
        message.setVisibility(View.VISIBLE);
        if(home==null && panel.getChildCount()==0)
            action(RETRY,android.R.drawable.ic_menu_rotate,()->submit(true,VaultHost::open,this::overview));
    }

    interface Task<T> { T run(VaultHost manager) throws Exception; }
    private <T> void submit(boolean authenticate,Task<T> action,Consumer<T> finish){
        if(!active() || busy || paused)return;
        busy(true);
        message.setVisibility(View.GONE);
        Runnable run=()->{
            if(!active() || paused){close();return;}
            Context app=parent.getApplicationContext();
            queue.execute(()->{
                try {
                    channel.check();
                    if(worker==null)worker=new VaultHost(channel,new AndroidCustody(app));
                    T next=action.run(worker);
                    channel.check();
                    main.post(()->{if(active()){busy(false);finish.accept(next);}});
                } catch(VaultChannel.Expired expired){main.post(this::close);}
                catch(VaultChannel.Pending waiting){main.post(()->problem(NEEDAPPROVAL));}
                catch(Exception failure){main.post(()->problem(FAILED));}
            });
        };
        if(!authenticate){run.run();return;}
        prompt=new CancellationSignal();
        try {VaultPrompt.ask(parent,prompt,()->{prompt=null;run.run();},()->{prompt=null;problem(FAILED);});}
        catch(RuntimeException denied){prompt=null;problem(FAILED);}
    }

    private LinearLayout column(Context context){
        LinearLayout result=new LinearLayout(context);
        result.setOrientation(LinearLayout.VERTICAL);
        return result;
    }

    private TextView label(Context theme,String text,boolean heading){
        TextView view=new TextView(theme);
        view.setTextSize(heading?18:16);
        view.setPadding(0,heading?2*gap:gap,0,gap);
        view.setText(text);
        view.setSaveEnabled(false);
        if(heading){
            view.setTypeface(Typeface.DEFAULT_BOLD);
            view.setAccessibilityHeading(true);
        }
        return view;
    }

    private Button button(Context theme,VaultText text,int icon,Runnable onClick){
        Button b=new Button(theme);
        b.setMinHeight(6*gap);
        b.setText(text.localized());
        b.setAllCaps(false);
        b.setFilterTouchesWhenObscured(true);
        b.setCompoundDrawablesRelativeWithIntrinsicBounds(icon,0,0,0);
        b.setCompoundDrawablePadding(gap);
        b.setOnClickListener(v->{if(active())onClick.run();});
        return b;
    }

    private void action(VaultText text,int icon,Runnable onClick){
        panel.addView(button(panel.getContext(),text,icon,onClick),new LinearLayout.LayoutParams(-1,-2));
    }

    private void note(String text){panel.addView(label(panel.getContext(),text,false));}
    private void section(String text){panel.addView(label(panel.getContext(),text,true));}
    private void showCode(String text){
        TextView code=label(panel.getContext(),text,false);
        code.setTextSize(18);
        code.setTypeface(Typeface.MONOSPACE);
        code.setTextDirection(View.TEXT_DIRECTION_LTR);
        code.setBreakStrategy(Layout.BREAK_STRATEGY_SIMPLE);
        code.setHyphenationFrequency(Layout.HYPHENATION_FREQUENCY_NONE);
        code.setTextIsSelectable(false);
        panel.addView(code);
    }
    private void page(VaultText title){
        clear();
        section(title.localized());
        if(home!=null)note("@"+home.username);
    }
    private void cancel(){
        action(CANCEL,android.R.drawable.ic_menu_close_clear_cancel,()->{
            queue.execute(()->worker.cancel());
            submit(false,VaultHost::open,this::overview);
        });
    }

    private void input(VaultText hint,int length,VaultText submit,Consumer<String> task){
        EditText field=new EditText(panel.getContext());
        entry=field;
        field.setTextSize(18);
        field.setTextDirection(View.TEXT_DIRECTION_LTR);
        field.setHint(hint.localized());
        field.setContentDescription(hint.localized());
        field.setSingleLine(true);
        field.setSaveEnabled(false);
        field.setImeOptions(EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING|EditorInfo.IME_ACTION_DONE);
        field.setFilterTouchesWhenObscured(true);
        field.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
            |(hint==KEY?InputType.TYPE_TEXT_VARIATION_PASSWORD:InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD));
        field.setFilters(new InputFilter[]{new InputFilter.LengthFilter(128)});
        field.setMinHeight(6*gap);
        panel.addView(field);
        Runnable deliver=()->{
            if(busy||!active())return;
            String value=field.getText().toString().trim();
            if((hint==DEVICECODE?value.replaceAll("\\s",""):value).length()!=length){
                field.setError((hint==KEY?INCORRECTKEY:MISMATCH).localized());return;
            }
            field.getText().clear();
            task.accept(value);
        };
        action(submit,android.R.drawable.ic_menu_send,deliver);
        field.setOnEditorActionListener((view,id,event)->{
            if(id!=EditorInfo.IME_ACTION_DONE)return false;
            // Privileged changes need an explicit button press, never the keyboard return key.
            if(submit!=APPROVE && submit!=REPLACE)deliver.run();
            else view.clearFocus();
            return true;
        });
    }

    private void overview(VaultHost.Home view){
        clear();
        home=view;
        section("@"+view.username);
        switch(view.access){
            case START:
                note(SAFETY.localized());
                action(BEGIN,android.R.drawable.ic_lock_lock,()->submit(false,VaultHost::begin,this::showRecovery));
                break;
            case CONNECT:
                action(PAIR,android.R.drawable.ic_menu_add,this::connect);
                action(RESTORE,android.R.drawable.ic_menu_revert,this::recover);
                break;
            case REPLACE_LOCAL:
                action(RESTORE,android.R.drawable.ic_menu_revert,this::recover);
                break;
            case TRUSTED:
                ProtectedFilePicker.Selection choice=ProtectedFilePicker.take(channel.account);
                if(choice!=null){
                    action(HEADING,android.R.drawable.ic_menu_revert,()->overview(home));
                    submit(true,manager->choice.inspect(parent.getContentResolver(),manager),details->confirmTransfer(choice,details));
                    return;
                }
                action(FILES,android.R.drawable.ic_menu_agenda,()->files(null));
                section(REQUESTS.localized());
                if(view.requests.isEmpty())note(NOREQUESTS.localized());
                for(VaultReview review:view.requests){
                    note((review.enrollsDevice()?ENROLL.localized():READ.localized()+" · "+review.purpose()));
                    deadline(review.expires);
                    action(REVIEW,android.R.drawable.ic_menu_view,()->decision(review));
                }
                section(DEVICES.localized());
                for(VaultState.Member member:view.devices){
                    if(member.signer.equals(home.me)){
                        note(CURRENTDEVICE.localized());
                        action(GETCODE,android.R.drawable.ic_menu_view,()->{
                            page(DEVICECODE);
                            showCode(member.code);
                            action(OPEN,android.R.drawable.ic_menu_close_clear_cancel,()->overview(view));
                        });
                    }else{
                        note(DateFormat.getDateTimeInstance().format(new Date(member.created)));
                        showCode(member.code);
                        action(REMOVE,android.R.drawable.ic_menu_delete,()->{
                            page(REMOVE);
                            showCode(member.code);
                            note(REMOVENOTE.localized());
                            action(REMOVE,android.R.drawable.ic_menu_delete,
                                ()->submit(true,manager->manager.remove(member.signer),this::overview));
                            cancel();
                        });
                    }
                }
        }
        action(REFRESH,android.R.drawable.ic_menu_rotate,()->submit(false,VaultHost::open,this::overview));
    }

    private void files(String after){
        submit(true,manager->manager.documents(after),list->{
            page(FILES);
            action(ADDFILE,android.R.drawable.ic_menu_add,()->{
                page(ADDFILE);
                note(ORIGINAL.localized());
                note(REOPENFILES.localized());
                action(ADDFILE,android.R.drawable.ic_menu_add,()->chooseFile(null));
                cancel();
            });
            if(list.items.isEmpty())note(NOFILES.localized());
            for(VaultDocument item:list.items){
                Button row=button(panel.getContext(),FILES,android.R.drawable.ic_menu_save,()->document(item));
                row.setText(item.name+"  · "+android.text.format.Formatter.formatFileSize(parent,item.size));
                row.setMaxLines(2);
                row.setEllipsize(TextUtils.TruncateAt.END);
                row.setGravity(Gravity.START|Gravity.CENTER_VERTICAL);
                panel.addView(row,new LinearLayout.LayoutParams(-1,-2));
            }
            if(list.more)action(MOREFILES,android.R.drawable.ic_media_next,()->files(list.items.get(list.items.size()-1).id));
            if(after!=null)action(FIRSTFILES,android.R.drawable.ic_media_previous,()->files(null));
            action(HEADING,android.R.drawable.ic_menu_revert,()->overview(home));
        });
    }

    private void document(VaultDocument item){
        page(FILES);
        section(item.name);
        note(android.text.format.Formatter.formatFileSize(parent,item.size));
        note(EXPORTWARNING.localized());
        note(REOPENFILES.localized());
        action(FILEEXPORT,android.R.drawable.ic_menu_save,()->chooseFile(item));
        action(REMOVEFILE,android.R.drawable.ic_menu_delete,()->{
            page(REMOVEFILE);
            section(item.name);
            note(REMOVEWARNING.localized());
            action(REMOVEFILE,android.R.drawable.ic_menu_delete,()->submit(true,manager->{
                manager.removeDocument(item);
                return FILEDELETED;
            },this::receipt));
            action(CANCEL,android.R.drawable.ic_menu_close_clear_cancel,()->document(item));
        });
        action(FILES,android.R.drawable.ic_menu_revert,()->files(null));
    }

    private void chooseFile(VaultDocument item){
        try {
            ProtectedFilePicker.choose(parent,channel.account,item);
            close();
        }catch(RuntimeException unavailable){problem(FILEFAILED);}
    }

    private void confirmTransfer(ProtectedFilePicker.Selection choice,ProtectedFilePicker.Details details){
        VaultText title=choice.export()?FILEEXPORT:ADDFILE;
        page(title);
        if(choice.export()){
            section(details.item.name);
            note(EXPORTWARNING.localized());
        }else note(ORIGINAL.localized());
        section(details.name);
        if(!choice.export())note(android.text.format.Formatter.formatFileSize(parent,details.size));
        action(title,android.R.drawable.ic_menu_save,()->submit(true,manager->{
            choice.finish(parent.getContentResolver(),manager,details);
            return FILESAVED;
        },this::receipt));
        cancel();
    }

    private void receipt(VaultText status){
        page(status);
        action(FILES,android.R.drawable.ic_menu_agenda,()->files(null));
        action(HEADING,android.R.drawable.ic_menu_revert,()->overview(home));
    }

    private void showRecovery(String value){
        page(SAVEKEY);
        showCode(value);
        note(CAUTION.localized());
        action(OPEN,android.R.drawable.ic_menu_edit,()->{
            page(REENTER);
            input(KEY,43,BEGIN,key->submit(true,manager->manager.finish(key),this::overview));
            cancel();
        });
        cancel();
    }
    private void recover(){
        page(REPLACE);
        note(WARNING.localized());
        input(KEY,43,REPLACE,key->submit(true,manager->manager.recover(key,true),this::overview));
        cancel();
    }
    private void deadline(long expires){
        note(EXPIRES.localized()+" · "+DateFormat.getTimeInstance().format(new Date(expires)));
    }
    private void connect(){
        page(PAIR);
        note(USECODE.localized());
        input(DEVICECODE,32,PAIR,code->submit(true,manager->manager.connect(code),comparison->{
            page(REVIEW);
            note(COMPARE.localized());
            showCode(comparison.code);
            deadline(comparison.expires);
            action(FINISH,android.R.drawable.ic_lock_lock,()->submit(true,manager->manager.accept(true),this::overview));
            cancel();
        }));
        cancel();
    }
    private void decision(VaultReview review){
        page(review.enrollsDevice()?ENROLL:READ);
        if(review.enrollsDevice())note(POWER.localized());
        else {note(READER.localized());showCode(review.purpose());}
        deadline(review.expires);
        note(COMPARE.localized());
        showCode(review.comparison.substring(0,review.comparison.length()-4)+"••••");
        input(LASTGROUP,4,APPROVE,group->{
            if(!review.comparison.endsWith(group.toLowerCase(java.util.Locale.ROOT))){problem(MISMATCH);return;}
            submit(true,manager->manager.decide(review,true,group),this::overview);
        });
        action(DECLINE,android.R.drawable.ic_menu_close_clear_cancel,
            ()->submit(true,manager->manager.decide(review,false,""),this::overview));
        cancel();
    }

    @Override public void onActivityPaused(Activity a){
        if(a==parent){paused=true;scroll.setVisibility(View.INVISIBLE);}
    }
    @Override public void onActivityResumed(Activity a){
        if(a==parent&&active()){paused=false;scroll.setVisibility(View.VISIBLE);}
    }
    @Override public void onActivityStopped(Activity a){if(a==parent)close();}
    @Override public void onActivityDestroyed(Activity a){if(a==parent)close();}
    @Override public void onActivitySaveInstanceState(Activity a,Bundle out){}
    @Override public void onActivityStarted(Activity a){}
    @Override public void onActivityCreated(Activity a,Bundle saved){}
}
