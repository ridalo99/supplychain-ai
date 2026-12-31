import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
export function demoPassword(role:string):string {
  const key=role.toUpperCase()+'_PASSWORD';
  const example=readFileSync(resolve(__dirname,'../../.env.example'),'utf8');
  const value=process.env[key]??example.split(/\r?\n/).find(line=>line.startsWith(key+'='))?.slice(key.length+1);
  if(!value) throw new Error('Missing local test configuration for '+key);
  return value;
}
