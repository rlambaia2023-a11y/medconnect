\set ON_ERROR_STOP 1
\timing off
set session_replication_role=replica;
insert into auth.users(id,email) select md5('u'||i)::uuid,'psi'||i||'@c.com' from generate_series(1,100) i;
insert into clinics(id,slug,name,doctor_name,council,approval,owner_id,contract_text) select md5('c'||i)::uuid,'carga-'||i,'C'||i,'Psi '||i,'CRP 03/12345','aprovado',md5('u'||i)::uuid,'x' from generate_series(1,100) i;
insert into clinic_members(clinic_id,user_id,role) select md5('c'||i)::uuid,md5('u'||i)::uuid,'psicologo' from generate_series(1,100) i;
insert into auth.users(id,email) select md5('pu'||i)::uuid,'pac'||i||'@c.com' from generate_series(1,20000) i;
insert into patients(id,clinic_id,user_id,name,cpf) select md5('p'||i)::uuid,md5('c'||(i%100+1))::uuid,md5('pu'||i)::uuid,'Paciente '||i,lpad(i::text,11,'0') from generate_series(1,20000) i;
insert into patient_records(patient_id,clinic_id,demand,anamnesis) select md5('p'||i)::uuid,md5('c'||(i%100+1))::uuid,repeat('texto ',50),jsonb_build_object('queixa',repeat('texto ',50)) from generate_series(1,20000) i;
insert into appointments(id,clinic_id,patient_id,starts_at,ends_at,status) select md5('a'||i)::uuid,md5('c'||((i%20000+1)%100+1))::uuid,md5('p'||(i%20000+1))::uuid,now()-(i%365||' days')::interval,now()-(i%365||' days')::interval+interval '50 min','finalizada' from generate_series(1,200000) i;
insert into consult_notes(appointment_id,clinic_id,text) select id,clinic_id,repeat('evolucao ',40) from appointments where type_name is null;
insert into documents(clinic_id,patient_id,title,file_path) select md5('c'||(i%100+1))::uuid,md5('p'||i)::uuid,'Doc','x' from generate_series(1,20000) i;
insert into receipts(clinic_id,patient_id,appointment_id,amount,file_path) select a.clinic_id,a.patient_id,a.id,10,'x' from appointments a where type_name is null limit 100000;
analyze;
