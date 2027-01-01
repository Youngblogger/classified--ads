$u=\App\Models\User::where('email','uthmanabdulwahab2019@gmail.com')->first(['id','name','email','is_verified_seller','seller_verified_at']);
$ads=\App\Models\Ad::where('user_id',$u->id)->latest()->limit(5)->get(['id','title','slug','status']);
echo json_encode(['user'=>$u,'ads'=>$ads]);
