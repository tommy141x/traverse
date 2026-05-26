import { defineEnv, string } from "void/env";

export default defineEnv({
	AUTH_DISCORD_CLIENT_ID: string().secret(),
	AUTH_DISCORD_CLIENT_SECRET: string().secret(),
	BETTER_AUTH_SECRET: string().secret(),
});
