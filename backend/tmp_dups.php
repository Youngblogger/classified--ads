 = DB::select("SELECT user_id, target_user_id, COALESCE(ad_id,0) as ad_id_key, COUNT(*) c FROM reviews GROUP BY user_id, target_user_id, COALESCE(ad_id,0) HAVING c > 1 LIMIT 10");
echo json_encode();
