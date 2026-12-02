export interface ReleaseCommandDeps {
  tsDir?: string;
  env?: Record<string, string | undefined>;
  log?: (text: string) => void;
  error?: (text: string) => void;
  run?: (cmd: string, args: string[]) => void;
  out?: (cmd: string, args: string[]) => string;
}

export function releaseCommand(argv: string[], deps?: ReleaseCommandDeps): number;
