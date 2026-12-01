export declare const KINDS: string[];
export declare const PLACEHOLDERS: string[];
export declare const MAX_LEN: number;
export declare function checkPost(row: unknown): { post: { kind: string; text: string }; error?: undefined } | { error: string; post?: undefined };
export declare function checkAccount(row: unknown): { account: { handle: string; name: string; bio: string; emoji: string; kinds: string[] }; error?: undefined } | { error: string; account?: undefined };
