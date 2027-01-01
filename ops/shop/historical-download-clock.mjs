import {useShopTestClock} from './test-clock.mjs';
// Only node:test isolated children exercise the supported historical PDF path.
// Real-date standalone smoke scripts and production never receive this clock.
// The separate 2027 test verifies rejection of a newly created Windows draft.
if(process.env.NODE_TEST_CONTEXT)useShopTestClock('2026-11-15T12:00:00Z');
