ALTER POLICY "Profile photo assets insertable by owner or admin" ON storage.objects WITH CHECK (((bucket_id = 'profile-photos'::text) AND (name ~ '^[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}\.(jpg|png|webp)$'::text) AND (COALESCE(((metadata ->> 'size'::text))::bigint, (0)::bigint) <= 5242880) AND ((((metadata ->> 'mimetype'::text) = 'image/jpeg'::text) AND (name ~ '\.jpg$'::text)) OR (((metadata ->> 'mimetype'::text) = 'image/png'::text) AND (name ~ '\.png$'::text)) OR (((metadata ->> 'mimetype'::text) = 'image/webp'::text) AND (name ~ '\.webp$'::text))) AND (( SELECT is_profile_photo_admin() AS is_profile_photo_admin) OR ((split_part(name, '/'::text, 1) = (( SELECT auth.uid() AS uid))::text) AND (EXISTS ( SELECT 1
   FROM user_access ua
  WHERE ((ua.user_id = ( SELECT auth.uid() AS uid)) AND (ua.status = 'approved'::text)))) AND (NOT (EXISTS ( SELECT 1
   FROM profile_photo_assets m
  WHERE ((m.user_id = ( SELECT auth.uid() AS uid)) AND (m.changed_at > (now() - '30 days'::interval)) AND (m.etag IS DISTINCT FROM NULLIF(TRIM(BOTH '"'::text FROM COALESCE((objects.metadata ->> 'eTag'::text), ''::text)), ''::text))))))))));

ALTER POLICY "Profile photos insertable by owner or admin" ON storage.objects WITH CHECK (((bucket_id = 'profile-photos'::text) AND (name ~ '^[0-9a-fA-F-]{36}/avatar$'::text) AND (COALESCE(((metadata ->> 'size'::text))::bigint, (0)::bigint) <= 5242880) AND (COALESCE((metadata ->> 'mimetype'::text), ''::text) = ANY (ARRAY['image/jpeg'::text, 'image/png'::text, 'image/webp'::text])) AND (( SELECT is_profile_photo_admin() AS is_profile_photo_admin) OR ((name = ((( SELECT auth.uid() AS uid))::text || '/avatar'::text)) AND (EXISTS ( SELECT 1
   FROM user_access ua
  WHERE ((ua.user_id = ( SELECT auth.uid() AS uid)) AND (ua.status = 'approved'::text)))) AND (NOT (EXISTS ( SELECT 1
   FROM profile_photo_metadata m
  WHERE ((m.user_id = ( SELECT auth.uid() AS uid)) AND (m.changed_at > (now() - '30 days'::interval)) AND (m.etag IS DISTINCT FROM NULLIF(TRIM(BOTH '"'::text FROM COALESCE((objects.metadata ->> 'eTag'::text), ''::text)), ''::text))))))))));

ALTER POLICY "Profile photos replaceable by owner or admin" ON storage.objects WITH CHECK (((bucket_id = 'profile-photos'::text) AND (name ~ '^[0-9a-fA-F-]{36}/avatar$'::text) AND (COALESCE(((metadata ->> 'size'::text))::bigint, (0)::bigint) <= 5242880) AND (COALESCE((metadata ->> 'mimetype'::text), ''::text) = ANY (ARRAY['image/jpeg'::text, 'image/png'::text, 'image/webp'::text])) AND (( SELECT is_profile_photo_admin() AS is_profile_photo_admin) OR ((name = ((( SELECT auth.uid() AS uid))::text || '/avatar'::text)) AND (EXISTS ( SELECT 1
   FROM user_access ua
  WHERE ((ua.user_id = ( SELECT auth.uid() AS uid)) AND (ua.status = 'approved'::text)))) AND (NOT (EXISTS ( SELECT 1
   FROM profile_photo_metadata m
  WHERE ((m.user_id = ( SELECT auth.uid() AS uid)) AND (m.changed_at > (now() - '30 days'::interval)) AND (m.etag IS DISTINCT FROM NULLIF(TRIM(BOTH '"'::text FROM COALESCE((objects.metadata ->> 'eTag'::text), ''::text)), ''::text))))))))));
