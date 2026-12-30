#!/bin/sh
# usage: run.sh database-file   (needs libandroid-json-java and libxerial-sqlite-jdbc-java)
cd "$(dirname "$0")"
CP=/usr/share/java/com.android.json.jar:/usr/share/java/sqlite-jdbc.jar
[ out/DbServer.class -nt ../../src/by/finance/app/FinanceDb.java ] && [ out/DbServer.class -nt by/finance/app/DbAccess.java ] ||
  javac -encoding utf-8 -cp $CP -d out android/content/Context.java android/database/Cursor.java android/database/DatabaseErrorHandler.java android/database/sqlite/SQLiteDatabase.java by/finance/app/DbAccess.java ../../src/by/finance/app/FinanceDb.java DbServer.java
exec java -Dfile.encoding=UTF-8 -cp out:$CP:/usr/share/java/slf4j-api.jar DbServer "$1"
