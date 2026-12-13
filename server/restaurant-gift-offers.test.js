import test from 'node:test';
import assert from 'node:assert/strict';
import {validateGiftDraft} from './restaurant-gift-offers.js';
const sample={title:'Ein Abend für zwei',faceValueCents:5000,quantity:10};
test('standard artwork falls back automatically',()=>{assert.deepEqual(validateGiftDraft(sample),{...sample,message:'',design:'standard',artworkId:null})});
test('invalid limits, text and assets rejected',()=>{for(const x of [{quantity:0},{quantity:10001},{faceValueCents:1.5},{faceValueCents:0},{title:''},{message:'a\u0000b'},{design:'custom'},{design:'unknown'}])assert.throws(()=>validateGiftDraft({...sample,...x}))});
test('custom artwork must have a valid ID',()=>{const artworkId='aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';assert.equal(validateGiftDraft({...sample,design:'custom',artworkId}).artworkId,artworkId)});
