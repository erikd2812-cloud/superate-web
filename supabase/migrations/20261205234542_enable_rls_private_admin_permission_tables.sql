-- Keep private administrative tables inaccessible to API roles while enforcing row-level security.
ALTER TABLE private.admin_audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.admin_permission_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.admin_permission_group_areas ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.admin_user_permission_groups ENABLE ROW LEVEL SECURITY;
