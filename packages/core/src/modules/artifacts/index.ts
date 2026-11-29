/** Public API of this module (ADR-0020). Other modules import only from here. */
export {
  collectArtifacts,
  writtenPathsOfToolUse,
  namedPathsOfText,
  relativeHint,
} from "./collect.ts";
