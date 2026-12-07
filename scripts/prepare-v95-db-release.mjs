/** Generate SQL to stdout only. Never executes it or reads a DB credential. */
import {readFileSync} from "node:fs";
import {buildV95ReleaseBundle} from "../domain/commercial/DatabaseReleaseBundleV95.js";
const args=process.argv.slice(2);
const value=k=>{const i=args.indexOf(k);return i<0?"":args[i+1]||"";};
if(args.some(a=>a==="--apply"))throw Error("Use --install to GENERATE SQL only, after independently verifying backup and restore evidence.");
process.stdout.write(buildV95ReleaseBundle({mode:args.includes("--install")?"install":"rehearse",backupReference:value("--backup-reference"),restoreReference:value("--restore-reference"),readDraft:p=>readFileSync(new URL("../"+p,import.meta.url),"utf8")}));
