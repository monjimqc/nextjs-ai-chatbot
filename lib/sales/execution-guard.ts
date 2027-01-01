import type { CapabilityScope } from "./capability-authority";
import { verifyCapability } from "./capability-authority";
export interface ExecutionRequest { readonly capabilityToken:string; readonly requiredScope:CapabilityScope; readonly conversationId:string; readonly offerId:string|null; readonly requestedDiscountRatio:number; readonly now?:Date; }
export interface ExecutionDecision { readonly allowed:boolean; readonly reason:"AUTHORIZED"|"CAPABILITY_INVALID"|"DISCOUNT_EXCEEDS_CAP"|"INVALID_DISCOUNT"; }
export function authorizeExecution(request:ExecutionRequest,secret:string):ExecutionDecision {
  if(!Number.isFinite(request.requestedDiscountRatio)||request.requestedDiscountRatio<0||request.requestedDiscountRatio>1) return {allowed:false,reason:"INVALID_DISCOUNT"};
  const verified=verifyCapability(request.capabilityToken,secret,{scope:request.requiredScope,conversationId:request.conversationId,offerId:request.offerId,now:request.now});
  if(!verified.valid||!verified.claims) return {allowed:false,reason:"CAPABILITY_INVALID"};
  if(request.requestedDiscountRatio>verified.claims.maxDiscountRatio) return {allowed:false,reason:"DISCOUNT_EXCEEDS_CAP"};
  return {allowed:true,reason:"AUTHORIZED"};
}
