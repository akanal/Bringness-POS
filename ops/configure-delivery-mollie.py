#!/usr/bin/env python3
"""Run interactively as root on the existing POS host. Never accepts secrets as arguments."""
import fcntl
import getpass
import os
from pathlib import Path
import re
import secrets
import stat
import tempfile
import warnings

CONFIG = Path('/opt/bringness-pos/config/app.env')
NAMES = ('DELIVERY_MOLLIE_CLIENT_ID', 'DELIVERY_MOLLIE_CLIENT_SECRET', 'DELIVERY_MOLLIE_TOKEN_KEY', 'SAVE_TASTE_MOLLIE_TEST')

def update_config(path, client_id, client_secret):
    if not re.fullmatch(r'app_[A-Za-z0-9]{1,100}',client_id):
        raise ValueError('Ungültige Mollie Client ID.')
    if not re.fullmatch(r'[A-Za-z0-9_-]{10,4096}',client_secret):
        raise ValueError('Ungültiger Mollie Client Secret.')
    path = Path(path)
    if path.parent.resolve() != path.parent or path.is_symlink():
        raise ValueError('Verknüpfte Konfigurationspfade sind nicht erlaubt.')
    parent = path.parent.stat()
    if parent.st_uid != os.geteuid() or parent.st_mode & 0o022:
        raise ValueError('Konfigurationsverzeichnis muss dem Administrator gehören und schreibgeschützt für andere sein.')
    lockfd = os.open(str(path)+'.delivery-mollie.lock', os.O_CREAT|os.O_RDWR|os.O_NOFOLLOW,0o600)
    try:
        lockstat=os.fstat(lockfd)
        if lockstat.st_uid != os.geteuid() or not stat.S_ISREG(lockstat.st_mode) or lockstat.st_nlink != 1 or lockstat.st_mode & 0o077:
            raise ValueError('Unsichere Sperrdatei. Nichts geändert.')
        fcntl.flock(lockfd,fcntl.LOCK_EX|fcntl.LOCK_NB)
        fd=os.open(path,os.O_RDONLY|os.O_NOFOLLOW)
        with os.fdopen(fd,'rb') as source:
            info=os.fstat(source.fileno())
            if not stat.S_ISREG(info.st_mode) or info.st_uid != os.geteuid() or info.st_nlink != 1 or info.st_mode & 0o077 or info.st_size > 1048576:
                raise ValueError('Konfiguration muss eine eigene reguläre Datei mit Rechten 600 sein. Nichts geändert.')
            original=source.read(1048577)
        text=original.decode('utf-8')
        lines=text.splitlines(keepends=True)
        pattern=re.compile(r'^\s*(?:export\s+)?(?:'+ '|'.join(NAMES) +r')\s*=')
        retained=''.join(line for line in lines if not pattern.match(line))
        if retained and not retained.endswith('\n'): retained+='\n'
        if re.search(r'^\s*(?:export\s+)?DELIVERY_MOLLIE_TOKEN_KEY\s*=', text, re.M):
            matches = re.findall(r'^DELIVERY_MOLLIE_TOKEN_KEY=([a-fA-F0-9]{64})$', text, re.M)
            if len(matches) != 1:
                raise ValueError('Vorhandener Verschlüsselungsschlüssel kann nicht sicher übernommen werden.')
            token_key = matches[0]
        else:
            token_key = secrets.token_hex(32)
        next_text = retained + (
            f'DELIVERY_MOLLIE_CLIENT_ID={client_id}\n'
            f'DELIVERY_MOLLIE_CLIENT_SECRET={client_secret}\n'
            f'DELIVERY_MOLLIE_TOKEN_KEY={token_key}\n'
            'SAVE_TASTE_MOLLIE_TEST=true\n'
        )
        backupfd,backup=tempfile.mkstemp(prefix=path.name+'.before-delivery-mollie-',dir=path.parent)
        with os.fdopen(backupfd,'wb') as dest: dest.write(original);dest.flush();os.fsync(dest.fileno())
        tempfd,temp=tempfile.mkstemp(prefix=path.name+'.next-',dir=path.parent)
        try:
            with os.fdopen(tempfd,'wb') as dest: dest.write(next_text.encode('utf-8'));dest.flush();os.fsync(dest.fileno())
            # Refuse a concurrent replacement even by another configuration tool.
            current=path.stat(follow_symlinks=False)
            if (current.st_ino,current.st_mtime_ns,current.st_size)!=(info.st_ino,info.st_mtime_ns,info.st_size):
                raise ValueError('Konfiguration wurde gleichzeitig geändert. Nichts überschrieben.')
            os.replace(temp,path)
            dirfd=os.open(path.parent,os.O_RDONLY|os.O_DIRECTORY)
            try: os.fsync(dirfd)
            finally: os.close(dirfd)
        finally:
            if os.path.exists(temp): os.unlink(temp)
    finally: os.close(lockfd)

def main():
    if os.geteuid()!=0: raise ValueError('Bitte direkt als Administrator auf dem Netcup-Server ausführen.')
    if not os.isatty(0): raise ValueError('Interaktive Serverkonsole erforderlich. Keine Schlüssel per Kommandozeile übergeben.')
    print('Bringness Lieferdienst: Mollie TEST geschützt hinterlegen.')
    client_id = input('Mollie Client ID: ').strip()
    with warnings.catch_warnings():
        warnings.simplefilter('error',getpass.GetPassWarning)
        client_secret = getpass.getpass('Mollie Client Secret (unsichtbar): ')
    update_config(CONFIG,client_id,client_secret)
    print('Geschützt gespeichert. Der laufende Dienst wurde nicht neu gestartet.')

if __name__=='__main__':
    try: main()
    except (ValueError,OSError,UnicodeError,getpass.GetPassWarning,EOFError):
        print('Konfiguration nicht abgeschlossen. Dateirechte, Administratorzugang und Eingabe prüfen. Keine geheimen Werte ausgegeben.')
        raise SystemExit(1)
