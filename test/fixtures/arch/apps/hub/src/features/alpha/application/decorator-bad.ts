/** Intentional D6 fixture: Decorator. */
function Injectable() {
  return (_target: unknown) => undefined;
}

@Injectable()
export class AlphaContainer {
  run() {
    return "no";
  }
}
