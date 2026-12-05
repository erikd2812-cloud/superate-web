-- Keep profile photo uploads aligned with the app's documented 5 MB maximum.
UPDATE storage.buckets
SET file_size_limit = 5242880
WHERE id = 'profile-photos';
