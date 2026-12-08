/** The list of systems in the prototype. OWNED BY THE COORDINATOR. */
import type { System } from "./core/types";
import { goals } from "./systems/goals/index";
import { knockon } from "./systems/knockon/index";
import { lines } from "./places/lines/index";
import { trade } from "./places/trade/index";
import { town } from "./places/town/index";
import { deep } from "./places/deep/index";
import { offices } from "./places/offices/index";
import { tote } from "./places/tote/index";

export const SYSTEMS: System[] = [goals, lines, trade, town, deep, offices, tote, knockon];
import { audit } from "./systems/audit/index"; SYSTEMS.push(audit);
import { progress } from "./systems/progress/index"; SYSTEMS.push(progress);
import { handbook } from "./systems/handbook/index"; SYSTEMS.push(handbook);
