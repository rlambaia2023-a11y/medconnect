X="psql -h 127.0.0.1 -p 5544 -U postgres -d psi -qAt"
U=$($X -c "select md5('u7')::uuid"); PU=$($X -c "select md5('pu606')::uuid"); C=$($X -c "select md5('c7')::uuid"); P=$($X -c "select id from patients where clinic_id='$C' limit 1")
m(){ $X <<Q | grep "Execution Time" | sort -t: -k2 -n | sed -n 2p | sed "s/^/$1: /"
set request.jwt.claims='{"sub":"$2","email":"x@c.com","role":"authenticated"}'; set role authenticated;
explain analyze $3; explain analyze $3; explain analyze $3;
Q
}
m "lista de pacientes" $U "select * from patients where clinic_id='$C' order by name"
m "agenda 30 dias" $U "select * from appointments where clinic_id='$C' and starts_at>now()-interval '30 days' order by starts_at"
m "ficha+sessoes" $U "select * from appointments where patient_id='$P' order by starts_at desc"
m "prontuario" $U "select * from patient_records where patient_id='$P'"
m "evolucoes do consultorio" $U "select * from consult_notes where clinic_id='$C' order by updated_at desc limit 1000"
m "documentos do paciente" $U "select * from documents where patient_id='$P'"
m "comprovantes" $U "select * from receipts where clinic_id='$C'"
m "entrar: meu vinculo" $U "select * from clinic_members where user_id='$U'"
m "entrar: minhas fichas" $PU "select * from patients where user_id='$PU'"
m "paciente: meus comprovantes" $PU "select * from receipts where patient_id=(select id from patients where user_id='$PU')"
