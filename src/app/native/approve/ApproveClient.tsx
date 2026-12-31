'use client';
import { useState } from 'react';
export default function ApproveClient({flow,user}:{flow:string;user:{id:string;name:string;email:string}}) {
 const [busy,setBusy]=useState(false); const [error,setError]=useState('');
 async function approve(){setBusy(true);setError('');try{const r=await fetch('/api/v1/auth/native/browser/authorize',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({flow,consent:true,userId:user.id})});if(!r.ok){const d=await r.json().catch(()=>({}));throw new Error(d.error||'Persetujuan gagal.');}window.location.assign(r.url);}catch(e){setError(e instanceof Error?e.message:'Persetujuan gagal.');setBusy(false);}}
 return <main style={{maxWidth:480,margin:'10vh auto',padding:24,fontFamily:'sans-serif'}}><h1>Izinkan FinTrack Desktop</h1><p>Desktop akan masuk sebagai <strong>{user.name}</strong> ({user.email}) dan dapat membaca serta menyimpan data keuangan akun ini.</p><p>Akses menggunakan sesi terpisah dan dapat dicabut dengan keluar dari desktop.</p><button disabled={busy} onClick={()=>void approve()}>Izinkan akses</button><a style={{marginLeft:16}} href="/">Batal</a>{error&&<p role="alert">{error}</p>}</main>;
}
