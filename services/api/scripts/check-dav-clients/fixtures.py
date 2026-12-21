# SPDX-License-Identifier: AGPL-3.0-only
# Writes a synthetic address book and calendar shaped like real exports
# (Apple grouped properties and groups, vCard 2.1/3.0/4.0, photos, year-less
# birthdays, folded notes; all-day, TZID, floating, recurring with overrides).
# Names are drawn from a fixed list and addresses use example domains.
# Usage: fixtures.py OUT_DIR CONTACTS PHOTO_KB
import os,random,base64,uuid,sys
random.seed(7)
out=sys.argv[1]; n=int(sys.argv[2]); photo_kb=int(sys.argv[3])
os.makedirs(out+'/contacts',exist_ok=True); os.makedirs(out+'/calendar',exist_ok=True)
first=['Anna','José','Zoë','Łukasz','Søren','Mei','Aiko','Олег','Fatima','Noah','Émilie','Giulia','Björn','Priya','Chloé','Mateo']
last=['Rossi','García','Müller','Nguyen','O\'Brien','Kowalski','Tanaka','Ivanov','Haddad','Smith','Dubois','van der Berg','Lindqvist','Patel','De Luca','Silva']
def fold(line):
    b=line.encode(); parts=[]
    while len(b)>75:
        cut=75
        while (b[cut]&0xC0)==0x80: cut-=1
        parts.append(b[:cut].decode()); b=b[cut:]
    parts.append(b.decode()); return '\r\n '.join(parts)
def card(i):
    f=random.choice(first); l=random.choice(last); uid=str(uuid.UUID(int=random.getrandbits(128))).upper()
    style=i%10
    if style==9: uid=f'{uid.lower()}@example.org'   # mail-style UID some clients emit
    v='4.0' if style==3 else '2.1' if style==7 else '3.0'
    L=['BEGIN:VCARD',f'VERSION:{v}','PRODID:-//Synthetic//Contacts 1.0//EN',f'UID:{uid}',
       f'N:{l};{f};;;',f'FN:{f} {l}']
    if style in (0,4): L+=[f'item1.EMAIL;type=INTERNET;type=pref:{f.lower()}.{i}@example.com','item1.X-ABLabel:_$!<Work>!$_']
    elif style==7: L+=[f'EMAIL;INTERNET:{i}@example.net']
    else: L+=[f'EMAIL;TYPE=HOME:{i}@example.com',f'EMAIL;TYPE=WORK:{i}.work@example.org']
    L+=[f'TEL;TYPE=CELL;TYPE=VOICE;TYPE=pref:+39 3{i:02d} 555 {i:04d}','TEL;TYPE=WORK:+1 (555) 010-'+f'{i%10000:04d}']
    if style in (1,5): L+=['ORG:Example\\, Inc.;Research','TITLE:Engineer']
    if style==2: L+=['ADR;TYPE=HOME:;;Via Roma 1\\, int. 3;Milano;MI;20100;Italia','BDAY;X-APPLE-OMIT-YEAR=1604:1604-04-12']
    if style==6: L+=['BDAY:--0412']
    if style==8: L+=[fold('NOTE:'+('Met at the conference; follow up about the draft. '*12).strip())]
    if style==3: L+=['KIND:individual','LANG;PREF=1:it']
    if photo_kb and style in (0,2,5):
        data=base64.b64encode(os.urandom(photo_kb*1024*3//4)).decode()
        L+=[fold('PHOTO;ENCODING=b;TYPE=JPEG:'+data)]
    L+=[f'REV:2026-11-{1+i%28:02d}T10:00:00Z','END:VCARD']
    return uid,'\r\n'.join(L)+'\r\n'
uids=[]
for i in range(n):
    uid,body=card(i); uids.append(uid)
    open(f'{out}/contacts/{uid}.vcf','w',newline='').write(body)
g=str(uuid.uuid4()).upper()
open(f'{out}/contacts/{g}.vcf','w',newline='').write('\r\n'.join(['BEGIN:VCARD','VERSION:3.0',f'UID:{g}','N:Family;;;;','FN:Family','X-ADDRESSBOOKSERVER-KIND:group']+[f'X-ADDRESSBOOKSERVER-MEMBER:urn:uuid:{u}' for u in uids[:5]]+['END:VCARD'])+'\r\n')
TZ='BEGIN:VTIMEZONE\r\nTZID:Europe/Rome\r\nBEGIN:STANDARD\r\nDTSTART:19701025T030000\r\nRRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU\r\nTZOFFSETFROM:+0200\r\nTZOFFSETTO:+0100\r\nEND:STANDARD\r\nBEGIN:DAYLIGHT\r\nDTSTART:19700329T020000\r\nRRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU\r\nTZOFFSETFROM:+0100\r\nTZOFFSETTO:+0200\r\nEND:DAYLIGHT\r\nEND:VTIMEZONE\r\n'
def cal(uid,body,tz=False): return 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Synthetic//Calendar 1.0//EN\r\n'+(TZ if tz else '')+body+'END:VCALENDAR\r\n'
for i in range(max(20,n//2)):
    uid=str(uuid.UUID(int=random.getrandbits(128))).upper(); m=1+i%12; d=1+i%27; k=i%6
    if k==0: ev=f'BEGIN:VEVENT\r\nUID:{uid}\r\nDTSTAMP:20261101T000000Z\r\nDTSTART;VALUE=DATE:2026{m:02d}{d:02d}\r\nDTEND;VALUE=DATE:2026{m:02d}{d+1:02d}\r\nSUMMARY:Holiday {i}\r\nEND:VEVENT\r\n'; tz=False
    elif k==1: ev=f'BEGIN:VEVENT\r\nUID:{uid}\r\nDTSTAMP:20261101T000000Z\r\nDTSTART;TZID=Europe/Rome:2026{m:02d}{d:02d}T090000\r\nDTEND;TZID=Europe/Rome:2026{m:02d}{d:02d}T100000\r\nSUMMARY:Meeting {i}\r\nLOCATION:Sala riunioni\\, piano 2\r\nBEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER:-PT15M\r\nDESCRIPTION:Reminder\r\nEND:VALARM\r\nEND:VEVENT\r\n'; tz=True
    elif k==2: ev=f'BEGIN:VEVENT\r\nUID:{uid}\r\nDTSTAMP:20261101T000000Z\r\nDTSTART;TZID=Europe/Rome:20260105T083000\r\nDURATION:PT30M\r\nRRULE:FREQ=WEEKLY;BYDAY=MO\r\nSUMMARY:Weekly sync {i}\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nUID:{uid}\r\nDTSTAMP:20261101T000000Z\r\nRECURRENCE-ID;TZID=Europe/Rome:20261221T083000\r\nDTSTART;TZID=Europe/Rome:20261221T110000\r\nDURATION:PT30M\r\nSUMMARY:Weekly sync {i} (moved)\r\nEND:VEVENT\r\n'; tz=True
    elif k==3: ev=f'BEGIN:VEVENT\r\nUID:{uid}\r\nDTSTAMP:20261101T000000Z\r\nDTSTART:2026{m:02d}{d:02d}T140000Z\r\nDTEND:2026{m:02d}{d:02d}T150000Z\r\nSUMMARY:Call {i}\r\nORGANIZER;CN="Anna Rossi":mailto:anna@example.com\r\nATTENDEE;CN=Noah Smith;PARTSTAT=ACCEPTED:mailto:noah@example.com\r\n'+fold('DESCRIPTION:'+'Agenda item\\n'*20)+'\r\nEND:VEVENT\r\n'; tz=False
    elif k==4: ev=f'BEGIN:VEVENT\r\nUID:{uid}\r\nDTSTAMP:20261101T000000Z\r\nDTSTART:2026{m:02d}{d:02d}T180000\r\nSUMMARY:Floating dinner {i}\r\nEND:VEVENT\r\n'; tz=False
    else: ev=f'BEGIN:VEVENT\r\nUID:{uid}\r\nDTSTAMP:20261101T000000Z\r\nDTSTART;VALUE=DATE:2025{m:02d}{d:02d}\r\nRRULE:FREQ=YEARLY\r\nSUMMARY:Birthday {i}\r\nEND:VEVENT\r\n'; tz=False
    open(f'{out}/calendar/{uid}.ics','w',newline='').write(cal(uid,ev,tz))
print(len(os.listdir(out+'/contacts')),'cards',len(os.listdir(out+'/calendar')),'events', sum(os.path.getsize(out+'/contacts/'+f) for f in os.listdir(out+'/contacts'))//1024,'KB of cards')
