import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
const root=new URL('../drizzle/',import.meta.url);
export function sqlite(path=':memory:') {
  const native=new DatabaseSync(path);
  native.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000; CREATE TABLE IF NOT EXISTS _schema_migrations(name TEXT PRIMARY KEY);');
  for(const migration of readdirSync(root).filter(x=>x.endsWith('.sql')).sort()){
    native.exec('BEGIN IMMEDIATE');
    try {
      if(!native.prepare('SELECT name FROM _schema_migrations WHERE name=?').get(migration)){
        native.exec(readFileSync(new URL(migration,root),'utf8'));
        native.prepare('INSERT INTO _schema_migrations VALUES(?)').run(migration);
      }
      native.exec('COMMIT');
    } catch(error){native.exec('ROLLBACK');throw error;}
  }
  return {
    prepare(sql){
      const bind=(...args)=>{
        const statement=native.prepare(sql);
        const execute=()=>({success:true,meta:{changes:Number(statement.run(...args).changes)}});
        return {run:execute,all:()=>({results:statement.all(...args)}),first:()=>statement.get(...args)||null};
      };
      return {bind};
    },
    batch(statements){
      native.exec('BEGIN IMMEDIATE');
      try {const results=statements.map(s=>s.run());native.exec('COMMIT');return results;}
      catch(error){native.exec('ROLLBACK');throw error;}
    },
    close(){native.close();},
  };
}
