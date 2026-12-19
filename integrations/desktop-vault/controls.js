(() => {
  "use strict";
  const stop = {__proto__: null, status: "form_unavailable"};
  if (window !== window.top || window.location.origin !== __ORIGIN__) return stop;
  const {action, phase, slot, plan, values} = __ARGS__;
  const native = {__proto__: null, status: "native"};
  const controls = [];
  const telegram = window.location.origin === "https://web.telegram.org";
  function scan(root) {
    for (const e of root.querySelectorAll("*")) {
      if (e.shadowRoot) scan(e.shadowRoot);
      if (!e.matches("input,textarea,[contenteditable]")) continue;
      if (e.tagName === "INPUT" && !/^(text|tel|email|number|password|search)$/.test(e.type)) continue;
      if (!e.matches("input,textarea") && (!e.isContentEditable || e.parentElement?.isContentEditable)) continue;
      if (!e.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}) ||
          !e.offsetWidth || !e.offsetHeight || e.readOnly || e.matches(":disabled")) continue;
      let blocked = false;
      for (let p=e; p; p=p.parentElement || p.getRootNode().host) {
        if (p.matches('[hidden],[inert],[aria-hidden=true],[aria-disabled=true],[aria-readonly=true]')) blocked=true;
      }
      if (!blocked) controls.push(e);
    }
  }
  scan(document);
  const fields = [], passwords = [], codes = [];
  let unsafe = false;
  for (const e of controls) {
    // Web A labels the country picker "sign-in-phone-code". It is neither
    // the phone number nor an OTP, even while the country menu is open.
    if (telegram && e.id==="sign-in-phone-code") continue;
    const attr = name => e.getAttribute(name) || "";
    const parent = e.parentElement;
    const adjacent = parent && parent.querySelectorAll("input,textarea,[contenteditable]").length===1
      ? parent.querySelector(":scope > label:not([for]),:scope > .label,:scope > .placeholder") : null;
    const refs = attr("aria-labelledby").split(/\s+/).map(id=>e.getRootNode().getElementById(id));
    const label = [...refs,...(e.labels || []),adjacent].map(n=>n?.textContent?.slice(0,120)).join(" ");
    const hint = [label, ...["aria-label","placeholder","data-placeholder","aria-placeholder","name","id",
      "autocomplete","class","data-testid"].map(attr)].join(" ").replace(/([a-z])([A-Z])/g,"$1 $2")
      .toLowerCase().replace(/[-_]/g," ");
    const group = e.closest('fieldset,[role="group"]');
    const context = (group?.getAttribute("aria-label") || group?.querySelector("legend")?.textContent || "").toLowerCase();
    const authCode = /^(code|код)$/i.test(label.trim() || attr("aria-label") || attr("placeholder")) &&
      e.closest('.page-authCode,.auth-code,[data-testid="verification-code"],form[action*="verify"]');
    const telegramCode = telegram && e.closest('.page-authCode,.page-auth-code,#auth-code-form,.auth-code-form') &&
      (e.matches('input:not([type=password]),[contenteditable]') && !e.matches('[type=search]'));
    const otp = telegramCode || authCode || /\b(otp|totp|one time code|verification code|sms code|login code|2fa|auth code)\b|код (подтверждения|из смс|входа)|одноразовый код/.test(hint+" "+context);
    const telegramPhone = telegram && e.closest('.page-sign,.page-signIn,#auth-phone-number-form,.auth-phone-number-form') &&
      (e.matches('[contenteditable][inputmode=decimal],[contenteditable][inputmode=numeric],#sign-in-phone-number') ||
       e.closest('.input-field-phone'));
    const phone = telegramPhone || e.type==="tel" || attr("inputmode")==="tel" || /\b(phone|mobile|telephone|tel|cellphone)\b|телефон|мобильн/.test(hint);
    const email = e.type==="email" || /\be ?mail\b|почт/.test(hint);
    const user = /\b(user ?name|log ?in|user id|identifier|account name)\b|логин|имя пользователя/.test(hint);
    if (e.type==="search" || e.closest('[role=search],[role=searchbox],[aria-multiline=true]') ||
        /search|message|comment|compose|newsletter|recipient|coupon|promo|contact us|поиск|сообщени|комментари|рассылк/.test(hint)) {
      if (phone || email || user || otp) unsafe=true;
      continue;
    }
    if (otp) codes.push(e);
    else if (e.type==="password") passwords.push(e);
    else if (phone || email || user) fields.push([e, phone && !email && (!user || telegram) ? "phone" : user || phone ? "identifier" : "email"]);
  }
  const targets = [];
  if (action==="code") {
    if (!codes.length) return unsafe ? stop : native;
    if (codes.length>1 && (codes.length<4 || codes.length>10 ||
        !codes.every(e=>e.parentElement===codes[0].parentElement && e.getAttribute("maxlength")==="1"))) return stop;
    for (const e of codes) targets.push([e,"code"]);
  } else {
    if (codes.length && !fields.length && !passwords.length) return {__proto__:null,status:"code_required"};
    if (fields.length>1 || passwords.length>2 || codes.length) return stop;
    if (telegram) {
      // QR view and ordinary chat must never produce a generic login card.
      if (fields.length && (fields[0][1]!=="phone" || passwords.length)) return stop;
      if (!fields.length && !passwords.length && document.querySelector('.page-signQR canvas, .qr-code, #auth-qr-form'))
        return {__proto__:null,status:"phone_login_required"};
    }
    if (!fields.length && (unsafe || !passwords.length)) return stop;
    if (fields.length) targets.push(fields[0]);
    if (action==="signup") {
      if (passwords.some(e=>e.autocomplete==="current-password")) return stop;
      if (passwords.length===2 && !passwords.every(e=>e.autocomplete==="new-password") &&
          !/confirm|repeat|again|повтор|подтвер/i.test(passwords[1].name+" "+passwords[1].placeholder)) return stop;
    } else {
      if (passwords.length>1 || passwords.some(e=>e.autocomplete==="new-password")) return stop;
    }
    for (const e of passwords) targets.push([e,"password"]);
  }
  if (!targets.length || targets.some(([e])=>(e.form || e.closest("form"))!==
      (targets[0][0].form || targets[0][0].closest("form")))) return stop;
  const kinds = targets.map(([,kind])=>kind).join(",");
  if (phase==="probe") {
    // cloneNode copies attributes, but not the node-local marker.
    targets.forEach(([e],i)=>{
      e.setAttribute(slot,i);
      Object.defineProperty(e,slot,{value:i,configurable:true});
      setTimeout(()=>{delete e[slot]},300000);
    });
    const nativePair = action==="login" && controls.length===2 && !unsafe && fields.length===1 &&
      passwords.length===1 && fields[0][0].tagName==="INPUT" && fields[0][0].form===passwords[0].form;
    return {__proto__:null,status:"matched",kinds,nativePair};
  }
  if (plan!==kinds) return stop;
  if (phase==="check") {
    if (targets.some(([e],i)=>!e.isConnected || e[slot]!==i || e.getAttribute(slot)!==String(i))) return stop;
    return {__proto__:null,status:"unchanged"};
  }
  for (const [i,[e,kind]] of targets.entries()) {
    if (!e.isConnected || e[slot]!==i || e.getAttribute(slot)!==String(i) || (kind==="password" && e.type!=="password")) return stop;
    const value=values[i];
    if (phase==="fill") {
      e.focus();
      if (!e.isConnected || e[slot]!==i || e.getAttribute(slot)!==String(i) || (kind==="password" && e.type!=="password")) return stop;
      if (e.isContentEditable) {
        if (kind==="password") return stop;
        e.textContent=value;
        window.getSelection()?.collapse(e,e.childNodes.length);
      } else {
        const proto=e.tagName==="TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto,"value").set.call(e,value);
      }
      e.dispatchEvent(new InputEvent("input",{bubbles:true,composed:true,inputType:"insertText",data:kind==="password"?null:value}));
      e.dispatchEvent(new Event("change",{bubbles:true,composed:true}));
    } else {
      delete e[slot];
      const actual=e.isContentEditable ? e.textContent : e.value;
      if (actual!==value && !(kind==="phone" && actual.replace(/\D/g,"")===value.replace(/\D/g,""))) return stop;
    }
  }
  return {__proto__:null,status:"filled"};
})()
