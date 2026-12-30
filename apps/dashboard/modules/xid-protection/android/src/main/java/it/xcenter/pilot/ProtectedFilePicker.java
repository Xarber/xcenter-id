// SPDX-License-Identifier: AGPL-3.0-only
package it.xcenter.pilot;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.database.Cursor;
import android.net.Uri;
import android.os.*;
import android.provider.DocumentsContract;
import android.provider.OpenableColumns;
import android.view.WindowManager;
import android.widget.Toast;
import java.io.*;
import static it.xcenter.pilot.VaultWire.require;

// The vault locks before Android leaves the app. A short-lived choice in the
// native process can be used once, by a fresh session for the same account.
// No exported activity, grant persistence, document contents or account token.
public final class ProtectedFilePicker extends Activity {
    private static final Handler main=new Handler(Looper.getMainLooper());
    private static Selection waiting;
    private static Intent picker;
    private Selection active;

    static final class Selection {
        private final String account,id;
        private Uri address;
        private final long expires=SystemClock.elapsedRealtime()+180_000;
        private Selection(String account,String id){this.account=account;this.id=id;}
        private boolean valid(){return SystemClock.elapsedRealtime()<expires;}
        boolean export(){return id!=null;}
        Details inspect(ContentResolver resolver,VaultHost host) throws Exception {
            require(valid());
            String[] fields={OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE};
            try(Cursor c=resolver.query(address,fields,null,null,null)){
                require(c!=null&&c.moveToFirst());
                String name=c.getString(c.getColumnIndexOrThrow(fields[0]));
                VaultDocument.validate(name);
                if(export())return new Details(name,0,host.document(id));
                int position=c.getColumnIndexOrThrow(fields[1]);
                require(!c.isNull(position)&&c.getType(position)==Cursor.FIELD_TYPE_INTEGER);
                long size=c.getLong(position);
                VaultDocument.blocks(size);
                return new Details(name,size,null);
            }
        }
        void finish(ContentResolver resolver,VaultHost host,Details approved) throws Exception {
            Details now=inspect(resolver,host);
            require(now.name.equals(approved.name)&&now.size==approved.size);
            if(export()){
                approved.item.matches(now.item);
                // Verify all sealed parts before attempting a user-directed export.
                host.readDocument(now.item,null);
                require(valid());
                try(OutputStream stream=resolver.openOutputStream(address,"wt")){
                    require(stream!=null);
                    host.readDocument(now.item,stream);
                }
            }else{
                try(InputStream stream=resolver.openInputStream(address)){
                    require(stream!=null);
                    host.saveDocument(now.name,now.size,false,stream);
                }
            }
        }
    }
    static final class Details {
        final String name;
        final long size;
        final VaultDocument item;
        Details(String name,long size,VaultDocument item){this.name=name;this.size=size;this.item=item;}
    }

    static Selection take(String account){
        if(waiting==null||waiting.address==null)return null;
        Selection result=waiting;
        waiting=null;
        return result.valid()&&result.account.equals(account)?result:null;
    }

    static void choose(Activity parent,String account,VaultDocument item){
        Intent intent=new Intent(item==null?Intent.ACTION_OPEN_DOCUMENT:Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE).setType(item==null?"*/*":"application/octet-stream");
        if(item!=null)intent.putExtra(Intent.EXTRA_TITLE,item.name);
        ResolveInfo result=parent.getPackageManager().resolveActivity(intent,
            PackageManager.MATCH_DEFAULT_ONLY|PackageManager.MATCH_SYSTEM_ONLY);
        require(result!=null&&result.activityInfo!=null);
        intent.setClassName(result.activityInfo.packageName,result.activityInfo.name);
        Selection request=new Selection(account,item==null?null:item.id);
        waiting=request;
        picker=intent;
        main.postDelayed(()->{if(waiting==request){waiting=null;picker=null;}},180_000);
        parent.startActivity(new Intent(parent,ProtectedFilePicker.class));
    }

    @Override protected void onCreate(Bundle state){
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        if(Build.VERSION.SDK_INT>=31)getWindow().setHideOverlayWindows(true);
        active=waiting;
        if(active==null||!active.valid()){finish();return;}
        if(state==null){
            Intent next=picker;
            picker=null;
            if(next==null){finish();return;}
            try{startActivityForResult(next,1);}
            catch(RuntimeException failure){waiting=null;finish();}
        }
    }

    @Override protected void onActivityResult(int request,int result,Intent intent){
        super.onActivityResult(request,result,intent);
        try{
            if(waiting==null||waiting!=active)return;
            Uri uri=intent==null?null:intent.getData();
            if(request!=1||result!=RESULT_OK||!active.valid()||uri==null||
                !ContentResolver.SCHEME_CONTENT.equals(uri.getScheme())||!DocumentsContract.isDocumentUri(this,uri)){
                waiting=null;return;
            }
            active.address=uri;
            Toast.makeText(this,VaultText.REOPENFILES.localized(),Toast.LENGTH_LONG).show();
        }finally{finish();}
    }
}
