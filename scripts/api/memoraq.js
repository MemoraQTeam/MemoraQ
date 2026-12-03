/**
 * MemoraQ API — modular functions to manage a MemoraQ account with an API key.
 * Runs in any modern browser, straight against Firebase (no server needed).
 *
 * ```js
 * import MemoraQ from 'https://memoraqteam.github.io/MemoraQ/scripts/api/memoraq.js';
 * const mq = await MemoraQ.connect('mq_…');
 * console.log(await mq.summary());
 * ```
 *
 * Full reference: docs/API.md
 */
import { ACTIONS, findAction } from './actions.js';
import { connect, describe, MemoraQClient, SDK_VERSION } from './client.js';
import { MemoraQError } from './errors.js';

export { connect, describe, MemoraQClient, MemoraQError, SDK_VERSION, ACTIONS, findAction };

const MemoraQ = { connect, describe, MemoraQError, version: SDK_VERSION };
export default MemoraQ;
