// Saved campaigns, by way of the local server (serve.py and mapfiles.py)
import { ask } from "../../game/fallout2.js";

const at = (kind, name) => kind + "/" + encodeURIComponent(name);
/** [{name, changed, official}], the latest first. */
export const savedCampaigns = () => ask("campaigns");
/** What is in the file, see read() in campaign.js. */
export const loadCampaign = name => ask(at("campaigns", name));
/** Save the text of a campaign under a name. Resolves to false if there is one by that name already and replace isn't set. */
export const saveCampaign = async (name, body, replace = false) => (await ask(at("campaigns", name) + (replace ? "?replace" : ""), { method: "POST", body })).saved;
/** Keep a copy of how a campaign was when it was opened. */
export const backUp = (name, body) => ask(at("campaign_backups", name) + "?replace", { method: "POST", body });
/** Keep a picture. Resolves to the name it got, which is made from what is in it. */
export const saveImage = async file => (await ask("campaign_images", { method: "POST", body: file })).saved;
/** The address of a picture. */
export const imageAt = name => "api/" + at("campaign_images", name);
