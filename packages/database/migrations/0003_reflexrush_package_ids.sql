-- Align Reflex Rush store package / bundle IDs with the shipped app (com.mzglabs.reflexrush).
-- Product IDs (onesecond_*) and application slug app_onesecond stay unchanged.
UPDATE purchase_applications
SET
  android_package_name = 'com.mzglabs.reflexrush',
  ios_bundle_id = 'com.mzglabs.reflexrush',
  updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE id = 'app_onesecond'
  AND (
    android_package_name IS NOT 'com.mzglabs.reflexrush'
    OR ios_bundle_id IS NOT 'com.mzglabs.reflexrush'
  );
