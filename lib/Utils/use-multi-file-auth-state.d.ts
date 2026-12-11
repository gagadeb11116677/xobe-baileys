import type { AuthenticationState } from '../Types/index.js';
import type { ILogger } from './logger.js';
/**
 * Stores the full authentication state in a single folder. Registered
 * credentials are protected from downgrade and backed up to creds.json.bak.
 */
export declare const useMultiFileAuthState: (folder: string, logger?: ILogger) => Promise<{
    state: AuthenticationState;
    saveCreds: () => Promise<void>;
}>;
