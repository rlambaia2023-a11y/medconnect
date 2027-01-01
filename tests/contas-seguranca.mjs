// Ensaio local (Postgres + simulador do Supabase): médico nunca troca a senha de master, de outro médico nem de paciente de outro consultório.
import {execSync} from 'child_process';
const sql=s=>execSync('psql -h 127.0.0.1 -p 5544 -U postgres -d con -qAt',{input:s,stdio:['pipe','pipe','ignore']}).toString().trim();
const U='http://127.0.0.1:5600';let ok=0,bad=0;const t=(n,c,x='')=>{c?ok++:bad++;console.log(c?'ok  ':'FALHA',n,c?'':x)};
sql("truncate auth.users cascade; truncate clinics cascade; delete from platform_admins; insert into platform_admins(email) values('master@x.com')");
const f=async(b,tk)=>(await fetch(U+'/functions/v1/conta',{method:'POST',headers:{'content-type':'application/json',...(tk?{authorization:'Bearer '+tk}:{})},body:JSON.stringify(b)})).json();
const login=async(e,p)=>(await (await fetch(U+'/auth/v1/token',{method:'POST',body:JSON.stringify({email:e,password:p})})).json()).access_token;
sql("insert into auth.users(email,encrypted_password) values('master@x.com','masterpass1')");
for(const[e,n] of [['a@x.com','Medico Ana Um'],['b@x.com','Medico Bia Dois']]) t('cadastra '+e,(await f({action:'signup_medico',email:e,password:'senha1234',doctor_name:n,council:'CRM 1'})).ok);
sql("set session_replication_role=replica; update clinics set plan_status='ativo'");
const A=await login('a@x.com','senha1234'),B=await login('b@x.com','senha1234'),MA=await login('master@x.com','masterpass1');
const ca=sql("select clinic_id from clinic_members where email='a@x.com'"),cb=sql("select clinic_id from clinic_members where email='b@x.com'");
const pac=(c,e,cpf)=>({action:'criar_paciente',clinic_id:c,email:e,name:'Paciente Teste',cpf,birth_date:'1990-01-01',phone:'75999990000'});
let i=0;for(const e of ['master@x.com','b@x.com']){const r=await f(pac(ca,e,'1111111111'+i++),A);const s=await f({action:'definir_senha',patient_id:r.patient_id,password:'invadida1'},A);t('médico não troca senha de '+e,!!s.error&&!await login(e,'invadida1'),JSON.stringify(s));}
// ficha sem conta + convite para e-mail do master
for(const[e,c] of [['master2@x.com','22222222220']]){}
sql("insert into platform_admins(email) values('m2@x.com'); insert into auth.users(email,encrypted_password) values('m2@x.com','masterpass2')");
const pid=sql(`insert into patients(clinic_id,name,cpf,birth_date,phone,email) values('${ca}','Ficha Solta','33333333333','1990-01-01','75999990000','m2@x.com') returning id`);
const r=await f({action:'reenviar_convite',patient_id:pid},A);const tok=(r.link||'').match(/ativar\/(.+)/)?.[1];
const at=tok?await f({action:'ativar',token:tok,password:'invadida2',lgpd:true}):{};
t('convite não troca senha do master',!tok&&!await login('m2@x.com','invadida2'),JSON.stringify([r,at]));t('ficha solta foi ligada',r.linked===true,JSON.stringify(r));
// convite antigo já emitido para conta de médico
const tk2=sql(`insert into patient_invites(clinic_id,patient_id,user_id) values('${ca}',(insert_p('x')),null) returning token`.replace("(insert_p('x')),null",`'${pid}',(select id from auth.users where email='b@x.com')`));sql(`update patients set validated_at=null where id='${pid}'`);
const o=await f({action:'ativar',token:tk2,password:'invadida3',lgpd:true});t('convite antigo de conta alheia é recusado',!!o.error&&!await login('b@x.com','invadida3'),JSON.stringify(o));
// uso normal
const n=await f(pac(ca,'pac@x.com','44444444444'),A);t('cadastra paciente novo',n.ok&&/ativar/.test(n.link),JSON.stringify(n));
const re=await f({action:'reenviar_convite',patient_id:n.patient_id},A);t('reenvia convite',/ativar/.test(re.link||''),JSON.stringify(re));
t('paciente ativa',(await f({action:'ativar',token:re.link.split('ativar/')[1],password:'paciente1',lgpd:true})).ok&&!!await login('pac@x.com','paciente1'));
t('médico redefine senha do próprio paciente',(await f({action:'definir_senha',patient_id:n.patient_id,password:'paciente2'},A)).ok&&!!await login('pac@x.com','paciente2'));
t('outro médico não redefine',!!(await f({action:'definir_senha',patient_id:n.patient_id,password:'invadida4'},B)).error);
const l=await f(pac(cb,'pac@x.com','44444444444'),B);t('mesmo paciente em outro consultório',l.ok&&l.linked,JSON.stringify(l));
t('conta compartilhada: médico não troca',!!(await f({action:'definir_senha',patient_id:n.patient_id,password:'invadida5'},A)).error);
t('master troca do paciente',(await f({action:'definir_senha',patient_id:n.patient_id,password:'paciente3'},MA)).ok);
t('master troca do médico',(await f({action:'definir_senha',clinic_id:cb,password:'medico1234'},MA)).ok&&!!await login('b@x.com','medico1234'));
console.log(ok+' ok, '+bad+' falhas');
