/** The letter of engagement: the first-visit guide, in the Company's voice. DOM-free (text only). */
import type { WorldState } from "../../core/types";

/** `sign` marks the sheet that carries the dotted line. */
export interface Sheet { head: string; body: string[]; sign?: boolean }

export function letter(st: WorldState): Sheet[] {
  // A hand is "you" on the books until the letter is signed.
  const signed = st.player.name !== "you";
  const crew = st.crews.find((c) => c.id === st.player.crewId);
  const mates = (crew?.members ?? []).filter((id) => id !== "you").map((id) => st.residents.find((r) => r.id === id)?.name ?? id);
  const street = st.residents.find((r) => r.id === "you")?.street ?? st.town.streets[0] ?? "";
  const ref = `PD/${String(st.seed).padStart(4, "0")}/${st.clock.era}`;
  const bot = st.player.bot;
  return [
    {
      head: "LETTER OF ENGAGEMENT",
      body: [
        `Ref. ${ref}. To: ${signed ? st.player.name : "the new hand"}, ${street}, ${st.town.name}.`,
        `You are engaged as a hand at the gate of the Works, on the books of ${crew?.name ?? "your branch"} with ${listOf(mates)}.`,
        `${st.town.name} stands outside the fence. Everything inside the fence is Company property. The Company holds each of the twelve lines on the working floors until a crew files a claim on it and wins the hearing.`,
        "Keep this letter. It will not be issued twice.",
      ],
    },
    {
      head: "YOUR MACHINE",
      body: [
        `You are issued ${bot.name}, a ${bot.kind}. It does one job a shift: a hold of two crates for the Company, your crew, a neighbour or the town, or a hearing, or a visit below or to the Offices with you.`,
        "Only the machine goes into a hearing, and only on its owner's press. Nothing you earn or carry home goes in with it.",
      ],
    },
    {
      head: "THE WHISTLE, THE DAY SHEET AND YOUR CHARGE",
      body: [
        "The Works sounds three whistles a day: 06.00, 14.00 and 22.00. Nothing moves between whistles. Every posting in the town is settled at its whistle.",
        "Your day sheet has a box for each of the next three whistles. Put a posting in a box and the machine does that job at that whistle. A posting costs no charge. Visit three times a day and fill one box at a time, or once and fill three.",
        `Charge is what you spend in person: below, in the Offices, at the bench, and 12 on a claim. Each whistle issues ${st.player.chargePerShift} and the bank holds ${st.player.chargeMax}.`,
        "Nothing is paid for turning up. While your lamp is lit, a week from your last press, a box you leave open is worked all the same.",
      ],
    },
    {
      head: "WHERE TO LOOK",
      body: [
        "The docket opens on the day sheet. A box you leave open is worked on the Company's waybill and paid at the whistle. Under it are offers of other work, from the town and from your crew or a neighbour. They are not sorted by pay.",
        "After each whistle the Shift Report says what your posting did, and what came of an offer you passed over when anything did. Pin one thing you are working toward and the sheet offers a posting for it above the others.",
        "Neighbours write to each other on printed slips. Press any name to open that resident's card.",
        "Your Induction card lists eight first jobs, one or two in each place. Seven pay 40 cr each, once. The eighth is your first claim: its fee is refunded, and a claim filed free refunds nothing. At the start of each era you pick one ambition of your own. The Audit closes the era after eight weeks. Credits and crates are cleared; the town keeps what it built.",
        "By Order.",
        signed
          ? "Signed and filed. The name stands on the books and is not changed."
          : "Sign at the foot of this sheet. The Company and the wall will have you under that name, and it is not changed afterwards.",
      ],
      sign: true,
    },
  ];
}

function listOf(names: string[]): string {
  if (!names.length) return "nobody yet";
  if (names.length === 1) return names[0]!;
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}
