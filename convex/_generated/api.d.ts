/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as admin from "../admin.js";
import type * as chat from "../chat.js";
import type * as crons from "../crons.js";
import type * as maintenance from "../maintenance.js";
import type * as members from "../members.js";
import type * as model_credits from "../model/credits.js";
import type * as model_erase from "../model/erase.js";
import type * as model_limits from "../model/limits.js";
import type * as model_matching from "../model/matching.js";
import type * as model_reports from "../model/reports.js";
import type * as model_scores from "../model/scores.js";
import type * as model_session from "../model/session.js";
import type * as model_switches from "../model/switches.js";
import type * as model_turnstile from "../model/turnstile.js";
import type * as ranking from "../ranking.js";
import type * as transfer from "../transfer.js";
import type * as work from "../work.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  admin: typeof admin;
  chat: typeof chat;
  crons: typeof crons;
  maintenance: typeof maintenance;
  members: typeof members;
  "model/credits": typeof model_credits;
  "model/erase": typeof model_erase;
  "model/limits": typeof model_limits;
  "model/matching": typeof model_matching;
  "model/reports": typeof model_reports;
  "model/scores": typeof model_scores;
  "model/session": typeof model_session;
  "model/switches": typeof model_switches;
  "model/turnstile": typeof model_turnstile;
  ranking: typeof ranking;
  transfer: typeof transfer;
  work: typeof work;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  rateLimiter: import("@convex-dev/rate-limiter/_generated/component.js").ComponentApi<"rateLimiter">;
};
