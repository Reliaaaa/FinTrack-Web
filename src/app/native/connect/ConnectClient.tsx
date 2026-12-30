'use client';
import { useState } from 'react';
export default function ConnectClient({redirectUri,state,challenge,requestedIntent,expectedUserId}:{redirectUri:string;state:string;challenge:string;requestedIntent?:'sign-in'|'link';expectedUserId:string}) {
 const [busy,setBusy]=useState(false); const [error,setError]=useState(''); const [password,setPassword]=useState(''); const [linkConfirmed,setLinkConfirmed]=useState(false);
 async function begin(intent:'sign-in'|'link') {
  setBusy(true); setError('');
  try {
   if(intent==='link'&&!password){setError('Masukkan kata sandi akun FinTrack.');setBusy(false);return;}
   if(intent==='link'&&!linkConfirmed){setError('Konfirmasikan tautan akun sebelum melanjutkan.');setBusy(false);return;}
   if(requestedIntent && requestedIntent!==intent) throw new Error('Jenis sambungan tidak cocok dengan permintaan desktop.');
   if(intent==='link'&&!expectedUserId) throw new Error('Identitas akun desktop tidak tersedia.');
   if(intent==='sign-in'&&expectedUserId) throw new Error('Permintaan masuk tidak boleh membawa identitas akun.');
   const response=await fetch('/api/v1/auth/native/browser/start',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({intent,redirectUri,state,challenge,password,...(intent==='link'?{expectedUserId,linkConfirmed}:{})})});
   const result=await response.json();
   if(!response.ok||typeof result.url!=='string') throw new Error(result.error||'Tidak dapat memulai masuk Google.');
   window.location.assign(result.url);
  } catch(e) {setError(e instanceof Error?e.message:'Tidak dapat memulai masuk Google.');setBusy(false);}
 }
 return <main style={{maxWidth:480,margin:'10vh auto',padding:24,fontFamily:'sans-serif'}}><h1>Hubungkan FinTrack Desktop</h1><p>Google akan membuka halaman FinTrack untuk melanjutkan. Setelah itu, tinjau akun dan setujui akses desktop secara terpisah.</p>{(!requestedIntent||requestedIntent==='sign-in')&&<button disabled={busy} onClick={()=>void begin('sign-in')}>Lanjutkan dengan Google</button>}{(!requestedIntent||requestedIntent==='link')&&<><p>Untuk menautkan Google ke akun FinTrack yang sedang masuk, konfirmasi kata sandi terlebih dahulu:</p><label>Kata sandi FinTrack <input type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)}/></label><p><label><input type="checkbox" checked={linkConfirmed} onChange={e=>setLinkConfirmed(e.target.checked)}/> Saya mengonfirmasi bahwa Google akan ditautkan ke akun FinTrack yang sedang masuk.</label></p><button disabled={busy||!linkConfirmed} onClick={()=>void begin('link')}>Tautkan Google ke akun ini</button></>}{error&&<p role="alert">{error}</p>}</main>;
}
