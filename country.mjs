// 当前操作的国家标签。默认保持原有的比利时用法，可用 VIC3_COUNTRY=KOR 切换。
export const COUNTRY = (process.env.VIC3_COUNTRY || 'BEL').toUpperCase()
