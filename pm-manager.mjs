export function pmGuidance(manager){
  return manager==='OGAS'
    ? {pmManager:'OGAS',pmAdvice:'OGAS 每月自动调节生产方式，AI 跳过日常调节'}
    : {pmManager:'AI',pmAdvice:'未确认 OGAS 接管，由 AI 评估和调节生产方式'}
}
