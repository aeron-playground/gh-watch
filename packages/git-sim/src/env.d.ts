// The only global the simulator needs. Browsers and Node both have it.
declare class TextEncoder {
  encode(text: string): Uint8Array;
}
