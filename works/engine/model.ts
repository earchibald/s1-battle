/**
 * The trained brain, loaded synchronously: the model file is imported as a JSON module, so the same line works under
 * Node (tsx) and in the browser (Vite turns it into a module). About 390 KB of source, decoded once on first use.
 */
import { TrainedNet, type ModelFile } from "../../src/brain/trained/net";
import modelJson from "../../public/models/trained-brain.json";

let net: TrainedNet | null | undefined;

/** The shipped network, or null if the model file does not match this build of the simulator. */
export function trainedNet(): TrainedNet | null {
  if (net === undefined) {
    try {
      net = new TrainedNet(modelJson as unknown as ModelFile);
    } catch (e) {
      console.warn("works/engine: the trained brain did not load; Company units fall back to the rule tree.", e);
      net = null;
    }
  }
  return net;
}
