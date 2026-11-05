
import ExcelJS from 'exceljs';
import { readFileSync } from 'node:fs';
const roster = JSON.parse(readFileSync('data/roster.json','utf8'));
const progName = Object.fromEntries(roster.programs.map(p=>[p.id,p.name]));
const byUser = Object.fromEntries(roster.users.map(u=>[u.username,u]));
const lines = readFileSync('data/runtime/initial-credentials.csv','utf8').trim().split('\n').slice(1);
const parse = l => [...l.matchAll(/"((?:[^"]|"")*)"/g)].map(m=>m[1].replaceAll('""','"'));
const wb = new ExcelJS.Workbook();
const ws = wb.addWorksheet('Kredensial KKNT');
ws.columns = [
  {header:'Nama',key:'nama',width:30},
  {header:'Username',key:'u',width:22},
  {header:'Password Sementara',key:'p',width:24},
  {header:'Role',key:'r',width:12},
  {header:'Jabatan/Divisi',key:'d',width:24},
  {header:'Proker',key:'pk',width:46},
];
ws.getRow(1).font={bold:true,color:{argb:'FFF7F5EB'}};
ws.getRow(1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF173F35'}};
for(const l of lines){
  const [nama,u,p]=parse(l); const info=byUser[u]||{};
  ws.addRow({nama,u,p,
    r:info.role==='superadmin'?'SUPERADMIN':(info.role==='bph'?'BPH':'Anggota'),
    d:info.bphTitle||info.division||'-',
    pk:(info.programIds||[]).map(id=>progName[id]).join(', ')||'-'});
}
ws.addRow({});
ws.addRow({nama:'Catatan: password ini WAJIB diganti saat login pertama. Jangan dipakai ulang. Login: http://116.206.196.21:8080'});
await wb.xlsx.writeFile('/home/jasa-raharja/.hermes/cache/documents/Kredensial-KKNT-Pak-Bima.xlsx');
console.log('rows:', lines.length);
