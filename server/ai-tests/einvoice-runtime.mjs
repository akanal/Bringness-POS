import assert from 'node:assert/strict';
import {initializeEInvoiceRuntime,eInvoiceRuntimeStatus} from '../einvoice-runtime.js';
const result=await initializeEInvoiceRuntime({forcePortable:process.env.EINVOICE_TEST_PORTABLE==='true'});assert.equal(result.ready,true);assert.equal(eInvoiceRuntimeStatus().ready,true);console.log('Official E-invoice runtime initialized and synthetic KoSIT self-check accepted.');
