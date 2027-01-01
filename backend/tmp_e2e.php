$seller = \App\Models\User::where('email','qa.seller.review@example.test')->first();
if(!$seller){ $seller = \App\Models\User::factory()->create(['name'=>'QA Review Seller','email'=>'qa.seller.review@example.test','role'=>'user','status'=>'active','verified'=>true,'email_verified_at'=>now()]); }
$buyer = \App\Models\User::where('email','qa.buyer.review@example.test')->first();
if(!$buyer){ $buyer = \App\Models\User::factory()->create(['name'=>'QA Review Buyer','email'=>'qa.buyer.review@example.test','role'=>'user','status'=>'active','verified'=>true,'email_verified_at'=>now()]); }
\Illuminate\Support\Facades\DB::table('personal_access_tokens')->where('name','e2e-review')->delete();
$buyerToken = $buyer->createToken('e2e-review')->plainTextToken;
$sellerToken = $seller->createToken('e2e-review')->plainTextToken;
// ensure conversation exists so buyer can review seller
if(!\App\Models\Conversation::where(function($q) use ($buyer,$seller){ $q->where('sender_id',$buyer->id)->where('receiver_id',$seller->id);})->orWhere(function($q) use ($buyer,$seller){ $q->where('sender_id',$seller->id)->where('receiver_id',$buyer->id);})->exists()){
  \App\Models\Conversation::create(['sender_id'=>$buyer->id,'receiver_id'=>$seller->id]);
}
echo json_encode(['seller_id'=>$seller->id,'buyer_id'=>$buyer->id,'buyer_token'=>$buyerToken,'seller_token'=>$sellerToken]);
