/**
 * Bootstrap（应用层启动入口，架构规范 §4）。
 * 目前仅做启动失败的可读错误兜底；配置、日志、资源清单初始化在此扩展。
 */
export function bootstrap(): void {
  window.addEventListener('error', (e) => {
    console.error('[BOOTSTRAP] 未捕获错误:', e.message, e.filename, e.lineno);
  });
  window.addEventListener('unhandledrejection', (e) => {
    console.error('[BOOTSTRAP] 未处理的 Promise 拒绝:', e.reason);
  });
}

bootstrap();
