// Generate 277 synthetic words. No real post, account metadata or share tokens.
const id='1234567890123456789';
const text=Array.from({length:277},(_,n)=>'item'+(n+1)+((n+1)%19===0||n===276?'.':'')).join(' ');
const post={id,lang:'en',type:'status',text};
module.exports={id,text,current:{code:200,status:post},legacy:{code:200,tweet:post}};
