const {test}=require('node:test')
const assert=require('node:assert/strict')
const {describe,select}=require('../assets/art-match.js')
const image=(paint)=>{
 const bytes=new Uint8ClampedArray(16*16*4)
 for(let y=0;y<16;y++) for(let x=0;x<16;x++){
  const i=4*(y*16+x)
  bytes.set([...paint(x,y),255],i)
 }
 return describe(bytes)
}
const scene=(x,y)=>[85+x*8,170-y*8,55+x*6+y*3]
const scene2=(x,y)=>[225-x*9,45+y*9,70+y*5]
const a={art:'A',descriptor:image(scene)}
const b={art:'B',descriptor:image(scene2)}
test('finds visual match independently of printed title',()=>{
 const dim=image((x,y)=>scene(x,y).map(v=>Math.round(v*.77+16)))
 assert.equal(select([dim],[b,a]).candidate.art,'A')
})
test('rejects blank input and an unrelated image',()=>{
 assert.equal(image(()=>[128,128,128]),null)
 assert.equal(select([null],[a]),null)
 assert.equal(select([image(scene2)],[a]),null)
})
test('does not guess when multiple artworks score alike',()=>{
 assert.equal(select([image(scene)],[a,{...a,art:'C'}]),null)
})
test('rejects a frame with no reference',()=>assert.equal(select([image(scene)],[]),null))
