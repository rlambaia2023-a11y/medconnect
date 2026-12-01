drop policy if exists arq_pat_i on storage.objects;
create policy arq_pat_i on storage.objects for insert to authenticated
  with check (bucket_id = 'arquivos'
    and (storage.foldername(objects.name))[2] in (select my_patient_ids()::text)
    and exists (select 1 from public.patients p where p.id::text = (storage.foldername(objects.name))[2]
                and p.user_id = auth.uid() and p.clinic_id::text = (storage.foldername(objects.name))[1]));
