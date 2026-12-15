// D06 and T30/P01. Literal 18-byte bodies, independent of migration and formatting.
const base = [
  ['A','01','K0001','000000001234','00001234',1005,'000012340000001005'],
  ['A','02','K0002','000000000001','00000001',8499,'000000010000008499'],
  ['B','01','K0003','000000001234','00001234',5000,'000012340000005000'],
  ['B','02','K0004','000099999999','99999999',1100,'999999990000001100']
]
const fifth = ['A','01','K0005','000000005678','00005678',1005,'000056780000001005']

export function original(id) {
  const rows = (id === 'T28' ? base : [...base,fifth]).map(
    ([tenant,branch,contract,id,old,fee,payload]) =>
      ({tenant,branch,contract,id,old,fee,state:'READY',reason:null,payload}))
  if (id === 'T28') rows.push({tenant:'A',branch:'01',contract:'K0102',id:'123400001234',
    old:null,fee:2000,state:'HOLD',reason:'ID_MAP_REQUIRED',payload:null})
  return {day:'2026-12-15',generation:1,rows}
}
