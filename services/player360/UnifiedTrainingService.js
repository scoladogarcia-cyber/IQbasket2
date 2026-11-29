import {trainingPayload} from "../../domain/player360/UnifiedTrainingV93.js";
export class UnifiedTrainingService{
 constructor(client){this.client=client?.supabase||client?.default||client;}
 async call(name,params={}){const {data,error}=await this.client.rpc(name,params);if(error)throw error;return data;}
 staff(teamSeasonId){return this.call("iq_v93_training_staff_feedback",{p_team_season_id:teamSeasonId});}
 save(draft){return this.call("iq_v93_training_save",trainingPayload(draft));}
 selfList(){return this.call("iq_v93_training_self_list");}
 selfSubmit(id,scores,notes){return this.call("iq_v93_training_self_submit",{p_participant_id:id,p_scores:scores,p_notes:notes||null});}
}
