
/* 账号安全门首帧锁：在应用绘制前同步锁住 #app（链接转 APP 的静态快照同样生效），
   检测通过后才解锁，保证任何情况下都不会先闪现使用页面。 */
(function(){try{document.documentElement.classList.add('an-gate-lock');}catch(e){}})();
