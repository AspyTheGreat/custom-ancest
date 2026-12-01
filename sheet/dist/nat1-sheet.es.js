function wo(e) {
  return e && e.__esModule && Object.prototype.hasOwnProperty.call(e, "default") ? e.default : e;
}
var ko = { exports: {} }, M = {};
/*
object-assign
(c) Sindre Sorhus
@license MIT
*/
var ii = Object.getOwnPropertySymbols, Qs = Object.prototype.hasOwnProperty, Ks = Object.prototype.propertyIsEnumerable;
function Ys(e) {
  if (e == null)
    throw new TypeError("Object.assign cannot be called with null or undefined");
  return Object(e);
}
function Xs() {
  try {
    if (!Object.assign)
      return !1;
    var e = new String("abc");
    if (e[5] = "de", Object.getOwnPropertyNames(e)[0] === "5")
      return !1;
    for (var t = {}, n = 0; n < 10; n++)
      t["_" + String.fromCharCode(n)] = n;
    var r = Object.getOwnPropertyNames(t).map(function(a) {
      return t[a];
    });
    if (r.join("") !== "0123456789")
      return !1;
    var l = {};
    return "abcdefghijklmnopqrst".split("").forEach(function(a) {
      l[a] = a;
    }), Object.keys(Object.assign({}, l)).join("") === "abcdefghijklmnopqrst";
  } catch {
    return !1;
  }
}
var xo = Xs() ? Object.assign : function(e, t) {
  for (var n, r = Ys(e), l, a = 1; a < arguments.length; a++) {
    n = Object(arguments[a]);
    for (var o in n)
      Qs.call(n, o) && (r[o] = n[o]);
    if (ii) {
      l = ii(n);
      for (var i = 0; i < l.length; i++)
        Ks.call(n, l[i]) && (r[l[i]] = n[l[i]]);
    }
  }
  return r;
};
/** @license React v16.14.0
 * react.production.min.js
 *
 * Copyright (c) Facebook, Inc. and its affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var ua = xo, ye = typeof Symbol == "function" && Symbol.for, Tn = ye ? Symbol.for("react.element") : 60103, Gs = ye ? Symbol.for("react.portal") : 60106, Js = ye ? Symbol.for("react.fragment") : 60107, Zs = ye ? Symbol.for("react.strict_mode") : 60108, qs = ye ? Symbol.for("react.profiler") : 60114, bs = ye ? Symbol.for("react.provider") : 60109, ec = ye ? Symbol.for("react.context") : 60110, tc = ye ? Symbol.for("react.forward_ref") : 60112, nc = ye ? Symbol.for("react.suspense") : 60113, rc = ye ? Symbol.for("react.memo") : 60115, lc = ye ? Symbol.for("react.lazy") : 60116, oi = typeof Symbol == "function" && Symbol.iterator;
function Nn(e) {
  for (var t = "https://reactjs.org/docs/error-decoder.html?invariant=" + e, n = 1; n < arguments.length; n++) t += "&args[]=" + encodeURIComponent(arguments[n]);
  return "Minified React error #" + e + "; visit " + t + " for the full message or use the non-minified dev environment for full errors and additional helpful warnings.";
}
var So = { isMounted: function() {
  return !1;
}, enqueueForceUpdate: function() {
}, enqueueReplaceState: function() {
}, enqueueSetState: function() {
} }, To = {};
function Wt(e, t, n) {
  this.props = e, this.context = t, this.refs = To, this.updater = n || So;
}
Wt.prototype.isReactComponent = {};
Wt.prototype.setState = function(e, t) {
  if (typeof e != "object" && typeof e != "function" && e != null) throw Error(Nn(85));
  this.updater.enqueueSetState(this, e, t, "setState");
};
Wt.prototype.forceUpdate = function(e) {
  this.updater.enqueueForceUpdate(this, e, "forceUpdate");
};
function No() {
}
No.prototype = Wt.prototype;
function sa(e, t, n) {
  this.props = e, this.context = t, this.refs = To, this.updater = n || So;
}
var ca = sa.prototype = new No();
ca.constructor = sa;
ua(ca, Wt.prototype);
ca.isPureReactComponent = !0;
var fa = { current: null }, Po = Object.prototype.hasOwnProperty, _o = { key: !0, ref: !0, __self: !0, __source: !0 };
function Oo(e, t, n) {
  var r, l = {}, a = null, o = null;
  if (t != null) for (r in t.ref !== void 0 && (o = t.ref), t.key !== void 0 && (a = "" + t.key), t) Po.call(t, r) && !_o.hasOwnProperty(r) && (l[r] = t[r]);
  var i = arguments.length - 2;
  if (i === 1) l.children = n;
  else if (1 < i) {
    for (var s = Array(i), d = 0; d < i; d++) s[d] = arguments[d + 2];
    l.children = s;
  }
  if (e && e.defaultProps) for (r in i = e.defaultProps, i) l[r] === void 0 && (l[r] = i[r]);
  return { $$typeof: Tn, type: e, key: a, ref: o, props: l, _owner: fa.current };
}
function ac(e, t) {
  return { $$typeof: Tn, type: e.type, key: t, ref: e.ref, props: e.props, _owner: e._owner };
}
function da(e) {
  return typeof e == "object" && e !== null && e.$$typeof === Tn;
}
function ic(e) {
  var t = { "=": "=0", ":": "=2" };
  return "$" + ("" + e).replace(/[=:]/g, function(n) {
    return t[n];
  });
}
var Io = /\/+/g, sr = [];
function Ro(e, t, n, r) {
  if (sr.length) {
    var l = sr.pop();
    return l.result = e, l.keyPrefix = t, l.func = n, l.context = r, l.count = 0, l;
  }
  return { result: e, keyPrefix: t, func: n, context: r, count: 0 };
}
function Mo(e) {
  e.result = null, e.keyPrefix = null, e.func = null, e.context = null, e.count = 0, 10 > sr.length && sr.push(e);
}
function hl(e, t, n, r) {
  var l = typeof e;
  (l === "undefined" || l === "boolean") && (e = null);
  var a = !1;
  if (e === null) a = !0;
  else switch (l) {
    case "string":
    case "number":
      a = !0;
      break;
    case "object":
      switch (e.$$typeof) {
        case Tn:
        case Gs:
          a = !0;
      }
  }
  if (a) return n(r, e, t === "" ? "." + br(e, 0) : t), 1;
  if (a = 0, t = t === "" ? "." : t + ":", Array.isArray(e)) for (var o = 0; o < e.length; o++) {
    l = e[o];
    var i = t + br(l, o);
    a += hl(l, i, n, r);
  }
  else if (e === null || typeof e != "object" ? i = null : (i = oi && e[oi] || e["@@iterator"], i = typeof i == "function" ? i : null), typeof i == "function") for (e = i.call(e), o = 0; !(l = e.next()).done; ) l = l.value, i = t + br(l, o++), a += hl(l, i, n, r);
  else if (l === "object") throw n = "" + e, Error(Nn(31, n === "[object Object]" ? "object with keys {" + Object.keys(e).join(", ") + "}" : n, ""));
  return a;
}
function vl(e, t, n) {
  return e == null ? 0 : hl(e, "", t, n);
}
function br(e, t) {
  return typeof e == "object" && e !== null && e.key != null ? ic(e.key) : t.toString(36);
}
function oc(e, t) {
  e.func.call(e.context, t, e.count++);
}
function uc(e, t, n) {
  var r = e.result, l = e.keyPrefix;
  e = e.func.call(e.context, t, e.count++), Array.isArray(e) ? gl(e, r, n, function(a) {
    return a;
  }) : e != null && (da(e) && (e = ac(e, l + (!e.key || t && t.key === e.key ? "" : ("" + e.key).replace(Io, "$&/") + "/") + n)), r.push(e));
}
function gl(e, t, n, r, l) {
  var a = "";
  n != null && (a = ("" + n).replace(Io, "$&/") + "/"), t = Ro(t, a, r, l), vl(e, uc, t), Mo(t);
}
var Do = { current: null };
function Le() {
  var e = Do.current;
  if (e === null) throw Error(Nn(321));
  return e;
}
var sc = { ReactCurrentDispatcher: Do, ReactCurrentBatchConfig: { suspense: null }, ReactCurrentOwner: fa, IsSomeRendererActing: { current: !1 }, assign: ua };
M.Children = { map: function(e, t, n) {
  if (e == null) return e;
  var r = [];
  return gl(e, r, null, t, n), r;
}, forEach: function(e, t, n) {
  if (e == null) return e;
  t = Ro(null, null, t, n), vl(e, oc, t), Mo(t);
}, count: function(e) {
  return vl(e, function() {
    return null;
  }, null);
}, toArray: function(e) {
  var t = [];
  return gl(e, t, null, function(n) {
    return n;
  }), t;
}, only: function(e) {
  if (!da(e)) throw Error(Nn(143));
  return e;
} };
M.Component = Wt;
M.Fragment = Js;
M.Profiler = qs;
M.PureComponent = sa;
M.StrictMode = Zs;
M.Suspense = nc;
M.__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED = sc;
M.cloneElement = function(e, t, n) {
  if (e == null) throw Error(Nn(267, e));
  var r = ua({}, e.props), l = e.key, a = e.ref, o = e._owner;
  if (t != null) {
    if (t.ref !== void 0 && (a = t.ref, o = fa.current), t.key !== void 0 && (l = "" + t.key), e.type && e.type.defaultProps) var i = e.type.defaultProps;
    for (s in t) Po.call(t, s) && !_o.hasOwnProperty(s) && (r[s] = t[s] === void 0 && i !== void 0 ? i[s] : t[s]);
  }
  var s = arguments.length - 2;
  if (s === 1) r.children = n;
  else if (1 < s) {
    i = Array(s);
    for (var d = 0; d < s; d++) i[d] = arguments[d + 2];
    r.children = i;
  }
  return {
    $$typeof: Tn,
    type: e.type,
    key: l,
    ref: a,
    props: r,
    _owner: o
  };
};
M.createContext = function(e, t) {
  return t === void 0 && (t = null), e = { $$typeof: ec, _calculateChangedBits: t, _currentValue: e, _currentValue2: e, _threadCount: 0, Provider: null, Consumer: null }, e.Provider = { $$typeof: bs, _context: e }, e.Consumer = e;
};
M.createElement = Oo;
M.createFactory = function(e) {
  var t = Oo.bind(null, e);
  return t.type = e, t;
};
M.createRef = function() {
  return { current: null };
};
M.forwardRef = function(e) {
  return { $$typeof: tc, render: e };
};
M.isValidElement = da;
M.lazy = function(e) {
  return { $$typeof: lc, _ctor: e, _status: -1, _result: null };
};
M.memo = function(e, t) {
  return { $$typeof: rc, type: e, compare: t === void 0 ? null : t };
};
M.useCallback = function(e, t) {
  return Le().useCallback(e, t);
};
M.useContext = function(e, t) {
  return Le().useContext(e, t);
};
M.useDebugValue = function() {
};
M.useEffect = function(e, t) {
  return Le().useEffect(e, t);
};
M.useImperativeHandle = function(e, t, n) {
  return Le().useImperativeHandle(e, t, n);
};
M.useLayoutEffect = function(e, t) {
  return Le().useLayoutEffect(e, t);
};
M.useMemo = function(e, t) {
  return Le().useMemo(e, t);
};
M.useReducer = function(e, t, n) {
  return Le().useReducer(e, t, n);
};
M.useRef = function(e) {
  return Le().useRef(e);
};
M.useState = function(e) {
  return Le().useState(e);
};
M.version = "16.14.0";
ko.exports = M;
var xt = ko.exports;
const u = /* @__PURE__ */ wo(xt);
var Fo = { exports: {} }, me = {}, zo = { exports: {} }, Lo = {};
/** @license React v0.19.1
 * scheduler.production.min.js
 *
 * Copyright (c) Facebook, Inc. and its affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
(function(e) {
  var t, n, r, l, a;
  if (typeof window > "u" || typeof MessageChannel != "function") {
    var o = null, i = null, s = function() {
      if (o !== null) try {
        var y = e.unstable_now();
        o(!0, y), o = null;
      } catch (x) {
        throw setTimeout(s, 0), x;
      }
    }, d = Date.now();
    e.unstable_now = function() {
      return Date.now() - d;
    }, t = function(y) {
      o !== null ? setTimeout(t, 0, y) : (o = y, setTimeout(s, 0));
    }, n = function(y, x) {
      i = setTimeout(y, x);
    }, r = function() {
      clearTimeout(i);
    }, l = function() {
      return !1;
    }, a = e.unstable_forceFrameRate = function() {
    };
  } else {
    var v = window.performance, E = window.Date, P = window.setTimeout, R = window.clearTimeout;
    if (typeof console < "u") {
      var b = window.cancelAnimationFrame;
      typeof window.requestAnimationFrame != "function" && console.error("This browser doesn't support requestAnimationFrame. Make sure that you load a polyfill in older browsers. https://fb.me/react-polyfills"), typeof b != "function" && console.error("This browser doesn't support cancelAnimationFrame. Make sure that you load a polyfill in older browsers. https://fb.me/react-polyfills");
    }
    if (typeof v == "object" && typeof v.now == "function") e.unstable_now = function() {
      return v.now();
    };
    else {
      var A = E.now();
      e.unstable_now = function() {
        return E.now() - A;
      };
    }
    var f = !1, c = null, p = -1, m = 5, g = 0;
    l = function() {
      return e.unstable_now() >= g;
    }, a = function() {
    }, e.unstable_forceFrameRate = function(y) {
      0 > y || 125 < y ? console.error("forceFrameRate takes a positive int between 0 and 125, forcing framerates higher than 125 fps is not unsupported") : m = 0 < y ? Math.floor(1e3 / y) : 5;
    };
    var C = new MessageChannel(), k = C.port2;
    C.port1.onmessage = function() {
      if (c !== null) {
        var y = e.unstable_now();
        g = y + m;
        try {
          c(!0, y) ? k.postMessage(null) : (f = !1, c = null);
        } catch (x) {
          throw k.postMessage(null), x;
        }
      } else f = !1;
    }, t = function(y) {
      c = y, f || (f = !0, k.postMessage(null));
    }, n = function(y, x) {
      p = P(function() {
        y(e.unstable_now());
      }, x);
    }, r = function() {
      R(p), p = -1;
    };
  }
  function _(y, x) {
    var I = y.length;
    y.push(x);
    e: for (; ; ) {
      var j = I - 1 >>> 1, V = y[j];
      if (V !== void 0 && 0 < le(V, x)) y[j] = x, y[I] = V, I = j;
      else break e;
    }
  }
  function O(y) {
    return y = y[0], y === void 0 ? null : y;
  }
  function T(y) {
    var x = y[0];
    if (x !== void 0) {
      var I = y.pop();
      if (I !== x) {
        y[0] = I;
        e: for (var j = 0, V = y.length; j < V; ) {
          var nt = 2 * (j + 1) - 1, rt = y[nt], Xt = nt + 1, wt = y[Xt];
          if (rt !== void 0 && 0 > le(rt, I)) wt !== void 0 && 0 > le(wt, rt) ? (y[j] = wt, y[Xt] = I, j = Xt) : (y[j] = rt, y[nt] = I, j = nt);
          else if (wt !== void 0 && 0 > le(wt, I)) y[j] = wt, y[Xt] = I, j = Xt;
          else break e;
        }
      }
      return x;
    }
    return null;
  }
  function le(y, x) {
    var I = y.sortIndex - x.sortIndex;
    return I !== 0 ? I : y.id - x.id;
  }
  var ae = [], je = [], $s = 1, J = null, K = 3, Fn = !1, tt = !1, Yt = !1;
  function zn(y) {
    for (var x = O(je); x !== null; ) {
      if (x.callback === null) T(je);
      else if (x.startTime <= y) T(je), x.sortIndex = x.expirationTime, _(ae, x);
      else break;
      x = O(je);
    }
  }
  function Zr(y) {
    if (Yt = !1, zn(y), !tt) if (O(ae) !== null) tt = !0, t(qr);
    else {
      var x = O(je);
      x !== null && n(Zr, x.startTime - y);
    }
  }
  function qr(y, x) {
    tt = !1, Yt && (Yt = !1, r()), Fn = !0;
    var I = K;
    try {
      for (zn(x), J = O(ae); J !== null && (!(J.expirationTime > x) || y && !l()); ) {
        var j = J.callback;
        if (j !== null) {
          J.callback = null, K = J.priorityLevel;
          var V = j(J.expirationTime <= x);
          x = e.unstable_now(), typeof V == "function" ? J.callback = V : J === O(ae) && T(ae), zn(x);
        } else T(ae);
        J = O(ae);
      }
      if (J !== null) var nt = !0;
      else {
        var rt = O(je);
        rt !== null && n(Zr, rt.startTime - x), nt = !1;
      }
      return nt;
    } finally {
      J = null, K = I, Fn = !1;
    }
  }
  function ai(y) {
    switch (y) {
      case 1:
        return -1;
      case 2:
        return 250;
      case 5:
        return 1073741823;
      case 4:
        return 1e4;
      default:
        return 5e3;
    }
  }
  var Ws = a;
  e.unstable_IdlePriority = 5, e.unstable_ImmediatePriority = 1, e.unstable_LowPriority = 4, e.unstable_NormalPriority = 3, e.unstable_Profiling = null, e.unstable_UserBlockingPriority = 2, e.unstable_cancelCallback = function(y) {
    y.callback = null;
  }, e.unstable_continueExecution = function() {
    tt || Fn || (tt = !0, t(qr));
  }, e.unstable_getCurrentPriorityLevel = function() {
    return K;
  }, e.unstable_getFirstCallbackNode = function() {
    return O(ae);
  }, e.unstable_next = function(y) {
    switch (K) {
      case 1:
      case 2:
      case 3:
        var x = 3;
        break;
      default:
        x = K;
    }
    var I = K;
    K = x;
    try {
      return y();
    } finally {
      K = I;
    }
  }, e.unstable_pauseExecution = function() {
  }, e.unstable_requestPaint = Ws, e.unstable_runWithPriority = function(y, x) {
    switch (y) {
      case 1:
      case 2:
      case 3:
      case 4:
      case 5:
        break;
      default:
        y = 3;
    }
    var I = K;
    K = y;
    try {
      return x();
    } finally {
      K = I;
    }
  }, e.unstable_scheduleCallback = function(y, x, I) {
    var j = e.unstable_now();
    if (typeof I == "object" && I !== null) {
      var V = I.delay;
      V = typeof V == "number" && 0 < V ? j + V : j, I = typeof I.timeout == "number" ? I.timeout : ai(y);
    } else I = ai(y), V = j;
    return I = V + I, y = { id: $s++, callback: x, priorityLevel: y, startTime: V, expirationTime: I, sortIndex: -1 }, V > j ? (y.sortIndex = V, _(je, y), O(ae) === null && y === O(je) && (Yt ? r() : Yt = !0, n(Zr, V - j))) : (y.sortIndex = I, _(ae, y), tt || Fn || (tt = !0, t(qr))), y;
  }, e.unstable_shouldYield = function() {
    var y = e.unstable_now();
    zn(y);
    var x = O(ae);
    return x !== J && J !== null && x !== null && x.callback !== null && x.startTime <= y && x.expirationTime < J.expirationTime || l();
  }, e.unstable_wrapCallback = function(y) {
    var x = K;
    return function() {
      var I = K;
      K = x;
      try {
        return y.apply(this, arguments);
      } finally {
        K = I;
      }
    };
  };
})(Lo);
zo.exports = Lo;
var cc = zo.exports;
/** @license React v16.14.0
 * react-dom.production.min.js
 *
 * Copyright (c) Facebook, Inc. and its affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
var Lr = xt, Z = xo, W = cc;
function h(e) {
  for (var t = "https://reactjs.org/docs/error-decoder.html?invariant=" + e, n = 1; n < arguments.length; n++) t += "&args[]=" + encodeURIComponent(arguments[n]);
  return "Minified React error #" + e + "; visit " + t + " for the full message or use the non-minified dev environment for full errors and additional helpful warnings.";
}
if (!Lr) throw Error(h(227));
function fc(e, t, n, r, l, a, o, i, s) {
  var d = Array.prototype.slice.call(arguments, 3);
  try {
    t.apply(n, d);
  } catch (v) {
    this.onError(v);
  }
}
var on = !1, cr = null, fr = !1, yl = null, dc = { onError: function(e) {
  on = !0, cr = e;
} };
function pc(e, t, n, r, l, a, o, i, s) {
  on = !1, cr = null, fc.apply(dc, arguments);
}
function mc(e, t, n, r, l, a, o, i, s) {
  if (pc.apply(this, arguments), on) {
    if (on) {
      var d = cr;
      on = !1, cr = null;
    } else throw Error(h(198));
    fr || (fr = !0, yl = d);
  }
}
var pa = null, jo = null, Uo = null;
function ui(e, t, n) {
  var r = e.type || "unknown-event";
  e.currentTarget = Uo(n), mc(r, t, void 0, e), e.currentTarget = null;
}
var dr = null, St = {};
function Ao() {
  if (dr) for (var e in St) {
    var t = St[e], n = dr.indexOf(e);
    if (!(-1 < n)) throw Error(h(96, e));
    if (!pr[n]) {
      if (!t.extractEvents) throw Error(h(97, e));
      pr[n] = t, n = t.eventTypes;
      for (var r in n) {
        var l = void 0, a = n[r], o = t, i = r;
        if (El.hasOwnProperty(i)) throw Error(h(99, i));
        El[i] = a;
        var s = a.phasedRegistrationNames;
        if (s) {
          for (l in s) s.hasOwnProperty(l) && si(s[l], o, i);
          l = !0;
        } else a.registrationName ? (si(a.registrationName, o, i), l = !0) : l = !1;
        if (!l) throw Error(h(98, r, e));
      }
    }
  }
}
function si(e, t, n) {
  if (Ut[e]) throw Error(h(100, e));
  Ut[e] = t, ma[e] = t.eventTypes[n].dependencies;
}
var pr = [], El = {}, Ut = {}, ma = {};
function Vo(e) {
  var t = !1, n;
  for (n in e) if (e.hasOwnProperty(n)) {
    var r = e[n];
    if (!St.hasOwnProperty(n) || St[n] !== r) {
      if (St[n]) throw Error(h(102, n));
      St[n] = r, t = !0;
    }
  }
  t && Ao();
}
var et = !(typeof window > "u" || typeof window.document > "u" || typeof window.document.createElement > "u"), Cl = null, Rt = null, Mt = null;
function ci(e) {
  if (e = jo(e)) {
    if (typeof Cl != "function") throw Error(h(280));
    var t = e.stateNode;
    t && (t = pa(t), Cl(e.stateNode, e.type, t));
  }
}
function Ho(e) {
  Rt ? Mt ? Mt.push(e) : Mt = [e] : Rt = e;
}
function Bo() {
  if (Rt) {
    var e = Rt, t = Mt;
    if (Mt = Rt = null, ci(e), t) for (e = 0; e < t.length; e++) ci(t[e]);
  }
}
function ha(e, t) {
  return e(t);
}
function $o(e, t, n, r, l) {
  return e(t, n, r, l);
}
function va() {
}
var Wo = ha, it = !1, el = !1;
function ga() {
  (Rt !== null || Mt !== null) && (va(), Bo());
}
function Qo(e, t, n) {
  if (el) return e(t, n);
  el = !0;
  try {
    return Wo(e, t, n);
  } finally {
    el = !1, ga();
  }
}
var hc = /^[:A-Z_a-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u02FF\u0370-\u037D\u037F-\u1FFF\u200C-\u200D\u2070-\u218F\u2C00-\u2FEF\u3001-\uD7FF\uF900-\uFDCF\uFDF0-\uFFFD][:A-Z_a-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u02FF\u0370-\u037D\u037F-\u1FFF\u200C-\u200D\u2070-\u218F\u2C00-\u2FEF\u3001-\uD7FF\uF900-\uFDCF\uFDF0-\uFFFD\-.0-9\u00B7\u0300-\u036F\u203F-\u2040]*$/, fi = Object.prototype.hasOwnProperty, di = {}, pi = {};
function vc(e) {
  return fi.call(pi, e) ? !0 : fi.call(di, e) ? !1 : hc.test(e) ? pi[e] = !0 : (di[e] = !0, !1);
}
function gc(e, t, n, r) {
  if (n !== null && n.type === 0) return !1;
  switch (typeof t) {
    case "function":
    case "symbol":
      return !0;
    case "boolean":
      return r ? !1 : n !== null ? !n.acceptsBooleans : (e = e.toLowerCase().slice(0, 5), e !== "data-" && e !== "aria-");
    default:
      return !1;
  }
}
function yc(e, t, n, r) {
  if (t === null || typeof t > "u" || gc(e, t, n, r)) return !0;
  if (r) return !1;
  if (n !== null) switch (n.type) {
    case 3:
      return !t;
    case 4:
      return t === !1;
    case 5:
      return isNaN(t);
    case 6:
      return isNaN(t) || 1 > t;
  }
  return !1;
}
function q(e, t, n, r, l, a) {
  this.acceptsBooleans = t === 2 || t === 3 || t === 4, this.attributeName = r, this.attributeNamespace = l, this.mustUseProperty = n, this.propertyName = e, this.type = t, this.sanitizeURL = a;
}
var Q = {};
"children dangerouslySetInnerHTML defaultValue defaultChecked innerHTML suppressContentEditableWarning suppressHydrationWarning style".split(" ").forEach(function(e) {
  Q[e] = new q(e, 0, !1, e, null, !1);
});
[["acceptCharset", "accept-charset"], ["className", "class"], ["htmlFor", "for"], ["httpEquiv", "http-equiv"]].forEach(function(e) {
  var t = e[0];
  Q[t] = new q(t, 1, !1, e[1], null, !1);
});
["contentEditable", "draggable", "spellCheck", "value"].forEach(function(e) {
  Q[e] = new q(e, 2, !1, e.toLowerCase(), null, !1);
});
["autoReverse", "externalResourcesRequired", "focusable", "preserveAlpha"].forEach(function(e) {
  Q[e] = new q(e, 2, !1, e, null, !1);
});
"allowFullScreen async autoFocus autoPlay controls default defer disabled disablePictureInPicture formNoValidate hidden loop noModule noValidate open playsInline readOnly required reversed scoped seamless itemScope".split(" ").forEach(function(e) {
  Q[e] = new q(e, 3, !1, e.toLowerCase(), null, !1);
});
["checked", "multiple", "muted", "selected"].forEach(function(e) {
  Q[e] = new q(e, 3, !0, e, null, !1);
});
["capture", "download"].forEach(function(e) {
  Q[e] = new q(e, 4, !1, e, null, !1);
});
["cols", "rows", "size", "span"].forEach(function(e) {
  Q[e] = new q(e, 6, !1, e, null, !1);
});
["rowSpan", "start"].forEach(function(e) {
  Q[e] = new q(e, 5, !1, e.toLowerCase(), null, !1);
});
var ya = /[\-:]([a-z])/g;
function Ea(e) {
  return e[1].toUpperCase();
}
"accent-height alignment-baseline arabic-form baseline-shift cap-height clip-path clip-rule color-interpolation color-interpolation-filters color-profile color-rendering dominant-baseline enable-background fill-opacity fill-rule flood-color flood-opacity font-family font-size font-size-adjust font-stretch font-style font-variant font-weight glyph-name glyph-orientation-horizontal glyph-orientation-vertical horiz-adv-x horiz-origin-x image-rendering letter-spacing lighting-color marker-end marker-mid marker-start overline-position overline-thickness paint-order panose-1 pointer-events rendering-intent shape-rendering stop-color stop-opacity strikethrough-position strikethrough-thickness stroke-dasharray stroke-dashoffset stroke-linecap stroke-linejoin stroke-miterlimit stroke-opacity stroke-width text-anchor text-decoration text-rendering underline-position underline-thickness unicode-bidi unicode-range units-per-em v-alphabetic v-hanging v-ideographic v-mathematical vector-effect vert-adv-y vert-origin-x vert-origin-y word-spacing writing-mode xmlns:xlink x-height".split(" ").forEach(function(e) {
  var t = e.replace(
    ya,
    Ea
  );
  Q[t] = new q(t, 1, !1, e, null, !1);
});
"xlink:actuate xlink:arcrole xlink:role xlink:show xlink:title xlink:type".split(" ").forEach(function(e) {
  var t = e.replace(ya, Ea);
  Q[t] = new q(t, 1, !1, e, "http://www.w3.org/1999/xlink", !1);
});
["xml:base", "xml:lang", "xml:space"].forEach(function(e) {
  var t = e.replace(ya, Ea);
  Q[t] = new q(t, 1, !1, e, "http://www.w3.org/XML/1998/namespace", !1);
});
["tabIndex", "crossOrigin"].forEach(function(e) {
  Q[e] = new q(e, 1, !1, e.toLowerCase(), null, !1);
});
Q.xlinkHref = new q("xlinkHref", 1, !1, "xlink:href", "http://www.w3.org/1999/xlink", !0);
["src", "href", "action", "formAction"].forEach(function(e) {
  Q[e] = new q(e, 1, !1, e.toLowerCase(), null, !0);
});
var ve = Lr.__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED;
ve.hasOwnProperty("ReactCurrentDispatcher") || (ve.ReactCurrentDispatcher = { current: null });
ve.hasOwnProperty("ReactCurrentBatchConfig") || (ve.ReactCurrentBatchConfig = { suspense: null });
function Ca(e, t, n, r) {
  var l = Q.hasOwnProperty(t) ? Q[t] : null, a = l !== null ? l.type === 0 : r ? !1 : !(!(2 < t.length) || t[0] !== "o" && t[0] !== "O" || t[1] !== "n" && t[1] !== "N");
  a || (yc(t, n, l, r) && (n = null), r || l === null ? vc(t) && (n === null ? e.removeAttribute(t) : e.setAttribute(t, "" + n)) : l.mustUseProperty ? e[l.propertyName] = n === null ? l.type === 3 ? !1 : "" : n : (t = l.attributeName, r = l.attributeNamespace, n === null ? e.removeAttribute(t) : (l = l.type, n = l === 3 || l === 4 && n === !0 ? "" : "" + n, r ? e.setAttributeNS(r, t, n) : e.setAttribute(t, n))));
}
var Ec = /^(.*)[\\\/]/, re = typeof Symbol == "function" && Symbol.for, Ln = re ? Symbol.for("react.element") : 60103, Tt = re ? Symbol.for("react.portal") : 60106, at = re ? Symbol.for("react.fragment") : 60107, Ko = re ? Symbol.for("react.strict_mode") : 60108, Yn = re ? Symbol.for("react.profiler") : 60114, Yo = re ? Symbol.for("react.provider") : 60109, Xo = re ? Symbol.for("react.context") : 60110, Cc = re ? Symbol.for("react.concurrent_mode") : 60111, wa = re ? Symbol.for("react.forward_ref") : 60112, Xn = re ? Symbol.for("react.suspense") : 60113, wl = re ? Symbol.for("react.suspense_list") : 60120, ka = re ? Symbol.for("react.memo") : 60115, Go = re ? Symbol.for("react.lazy") : 60116, Jo = re ? Symbol.for("react.block") : 60121, mi = typeof Symbol == "function" && Symbol.iterator;
function Gt(e) {
  return e === null || typeof e != "object" ? null : (e = mi && e[mi] || e["@@iterator"], typeof e == "function" ? e : null);
}
function wc(e) {
  if (e._status === -1) {
    e._status = 0;
    var t = e._ctor;
    t = t(), e._result = t, t.then(function(n) {
      e._status === 0 && (n = n.default, e._status = 1, e._result = n);
    }, function(n) {
      e._status === 0 && (e._status = 2, e._result = n);
    });
  }
}
function Fe(e) {
  if (e == null) return null;
  if (typeof e == "function") return e.displayName || e.name || null;
  if (typeof e == "string") return e;
  switch (e) {
    case at:
      return "Fragment";
    case Tt:
      return "Portal";
    case Yn:
      return "Profiler";
    case Ko:
      return "StrictMode";
    case Xn:
      return "Suspense";
    case wl:
      return "SuspenseList";
  }
  if (typeof e == "object") switch (e.$$typeof) {
    case Xo:
      return "Context.Consumer";
    case Yo:
      return "Context.Provider";
    case wa:
      var t = e.render;
      return t = t.displayName || t.name || "", e.displayName || (t !== "" ? "ForwardRef(" + t + ")" : "ForwardRef");
    case ka:
      return Fe(e.type);
    case Jo:
      return Fe(e.render);
    case Go:
      if (e = e._status === 1 ? e._result : null) return Fe(e);
  }
  return null;
}
function xa(e) {
  var t = "";
  do {
    e: switch (e.tag) {
      case 3:
      case 4:
      case 6:
      case 7:
      case 10:
      case 9:
        var n = "";
        break e;
      default:
        var r = e._debugOwner, l = e._debugSource, a = Fe(e.type);
        n = null, r && (n = Fe(r.type)), r = a, a = "", l ? a = " (at " + l.fileName.replace(Ec, "") + ":" + l.lineNumber + ")" : n && (a = " (created by " + n + ")"), n = `
    in ` + (r || "Unknown") + a;
    }
    t += n, e = e.return;
  } while (e);
  return t;
}
function Ze(e) {
  switch (typeof e) {
    case "boolean":
    case "number":
    case "object":
    case "string":
    case "undefined":
      return e;
    default:
      return "";
  }
}
function Zo(e) {
  var t = e.type;
  return (e = e.nodeName) && e.toLowerCase() === "input" && (t === "checkbox" || t === "radio");
}
function kc(e) {
  var t = Zo(e) ? "checked" : "value", n = Object.getOwnPropertyDescriptor(e.constructor.prototype, t), r = "" + e[t];
  if (!e.hasOwnProperty(t) && typeof n < "u" && typeof n.get == "function" && typeof n.set == "function") {
    var l = n.get, a = n.set;
    return Object.defineProperty(e, t, { configurable: !0, get: function() {
      return l.call(this);
    }, set: function(o) {
      r = "" + o, a.call(this, o);
    } }), Object.defineProperty(e, t, { enumerable: n.enumerable }), { getValue: function() {
      return r;
    }, setValue: function(o) {
      r = "" + o;
    }, stopTracking: function() {
      e._valueTracker = null, delete e[t];
    } };
  }
}
function jn(e) {
  e._valueTracker || (e._valueTracker = kc(e));
}
function qo(e) {
  if (!e) return !1;
  var t = e._valueTracker;
  if (!t) return !0;
  var n = t.getValue(), r = "";
  return e && (r = Zo(e) ? e.checked ? "true" : "false" : e.value), e = r, e !== n ? (t.setValue(e), !0) : !1;
}
function kl(e, t) {
  var n = t.checked;
  return Z({}, t, { defaultChecked: void 0, defaultValue: void 0, value: void 0, checked: n ?? e._wrapperState.initialChecked });
}
function hi(e, t) {
  var n = t.defaultValue == null ? "" : t.defaultValue, r = t.checked != null ? t.checked : t.defaultChecked;
  n = Ze(t.value != null ? t.value : n), e._wrapperState = { initialChecked: r, initialValue: n, controlled: t.type === "checkbox" || t.type === "radio" ? t.checked != null : t.value != null };
}
function bo(e, t) {
  t = t.checked, t != null && Ca(e, "checked", t, !1);
}
function xl(e, t) {
  bo(e, t);
  var n = Ze(t.value), r = t.type;
  if (n != null) r === "number" ? (n === 0 && e.value === "" || e.value != n) && (e.value = "" + n) : e.value !== "" + n && (e.value = "" + n);
  else if (r === "submit" || r === "reset") {
    e.removeAttribute("value");
    return;
  }
  t.hasOwnProperty("value") ? Sl(e, t.type, n) : t.hasOwnProperty("defaultValue") && Sl(e, t.type, Ze(t.defaultValue)), t.checked == null && t.defaultChecked != null && (e.defaultChecked = !!t.defaultChecked);
}
function vi(e, t, n) {
  if (t.hasOwnProperty("value") || t.hasOwnProperty("defaultValue")) {
    var r = t.type;
    if (!(r !== "submit" && r !== "reset" || t.value !== void 0 && t.value !== null)) return;
    t = "" + e._wrapperState.initialValue, n || t === e.value || (e.value = t), e.defaultValue = t;
  }
  n = e.name, n !== "" && (e.name = ""), e.defaultChecked = !!e._wrapperState.initialChecked, n !== "" && (e.name = n);
}
function Sl(e, t, n) {
  (t !== "number" || e.ownerDocument.activeElement !== e) && (n == null ? e.defaultValue = "" + e._wrapperState.initialValue : e.defaultValue !== "" + n && (e.defaultValue = "" + n));
}
function xc(e) {
  var t = "";
  return Lr.Children.forEach(e, function(n) {
    n != null && (t += n);
  }), t;
}
function Tl(e, t) {
  return e = Z({ children: void 0 }, t), (t = xc(t.children)) && (e.children = t), e;
}
function Dt(e, t, n, r) {
  if (e = e.options, t) {
    t = {};
    for (var l = 0; l < n.length; l++) t["$" + n[l]] = !0;
    for (n = 0; n < e.length; n++) l = t.hasOwnProperty("$" + e[n].value), e[n].selected !== l && (e[n].selected = l), l && r && (e[n].defaultSelected = !0);
  } else {
    for (n = "" + Ze(n), t = null, l = 0; l < e.length; l++) {
      if (e[l].value === n) {
        e[l].selected = !0, r && (e[l].defaultSelected = !0);
        return;
      }
      t !== null || e[l].disabled || (t = e[l]);
    }
    t !== null && (t.selected = !0);
  }
}
function Nl(e, t) {
  if (t.dangerouslySetInnerHTML != null) throw Error(h(91));
  return Z({}, t, { value: void 0, defaultValue: void 0, children: "" + e._wrapperState.initialValue });
}
function gi(e, t) {
  var n = t.value;
  if (n == null) {
    if (n = t.children, t = t.defaultValue, n != null) {
      if (t != null) throw Error(h(92));
      if (Array.isArray(n)) {
        if (!(1 >= n.length)) throw Error(h(93));
        n = n[0];
      }
      t = n;
    }
    t == null && (t = ""), n = t;
  }
  e._wrapperState = { initialValue: Ze(n) };
}
function eu(e, t) {
  var n = Ze(t.value), r = Ze(t.defaultValue);
  n != null && (n = "" + n, n !== e.value && (e.value = n), t.defaultValue == null && e.defaultValue !== n && (e.defaultValue = n)), r != null && (e.defaultValue = "" + r);
}
function yi(e) {
  var t = e.textContent;
  t === e._wrapperState.initialValue && t !== "" && t !== null && (e.value = t);
}
var tu = { html: "http://www.w3.org/1999/xhtml", svg: "http://www.w3.org/2000/svg" };
function nu(e) {
  switch (e) {
    case "svg":
      return "http://www.w3.org/2000/svg";
    case "math":
      return "http://www.w3.org/1998/Math/MathML";
    default:
      return "http://www.w3.org/1999/xhtml";
  }
}
function Pl(e, t) {
  return e == null || e === "http://www.w3.org/1999/xhtml" ? nu(t) : e === "http://www.w3.org/2000/svg" && t === "foreignObject" ? "http://www.w3.org/1999/xhtml" : e;
}
var Un, ru = function(e) {
  return typeof MSApp < "u" && MSApp.execUnsafeLocalFunction ? function(t, n, r, l) {
    MSApp.execUnsafeLocalFunction(function() {
      return e(t, n, r, l);
    });
  } : e;
}(function(e, t) {
  if (e.namespaceURI !== tu.svg || "innerHTML" in e) e.innerHTML = t;
  else {
    for (Un = Un || document.createElement("div"), Un.innerHTML = "<svg>" + t.valueOf().toString() + "</svg>", t = Un.firstChild; e.firstChild; ) e.removeChild(e.firstChild);
    for (; t.firstChild; ) e.appendChild(t.firstChild);
  }
});
function hn(e, t) {
  if (t) {
    var n = e.firstChild;
    if (n && n === e.lastChild && n.nodeType === 3) {
      n.nodeValue = t;
      return;
    }
  }
  e.textContent = t;
}
function An(e, t) {
  var n = {};
  return n[e.toLowerCase()] = t.toLowerCase(), n["Webkit" + e] = "webkit" + t, n["Moz" + e] = "moz" + t, n;
}
var Nt = { animationend: An("Animation", "AnimationEnd"), animationiteration: An("Animation", "AnimationIteration"), animationstart: An("Animation", "AnimationStart"), transitionend: An("Transition", "TransitionEnd") }, tl = {}, lu = {};
et && (lu = document.createElement("div").style, "AnimationEvent" in window || (delete Nt.animationend.animation, delete Nt.animationiteration.animation, delete Nt.animationstart.animation), "TransitionEvent" in window || delete Nt.transitionend.transition);
function jr(e) {
  if (tl[e]) return tl[e];
  if (!Nt[e]) return e;
  var t = Nt[e], n;
  for (n in t) if (t.hasOwnProperty(n) && n in lu) return tl[e] = t[n];
  return e;
}
var au = jr("animationend"), iu = jr("animationiteration"), ou = jr("animationstart"), uu = jr("transitionend"), rn = "abort canplay canplaythrough durationchange emptied encrypted ended error loadeddata loadedmetadata loadstart pause play playing progress ratechange seeked seeking stalled suspend timeupdate volumechange waiting".split(" "), Ei = new (typeof WeakMap == "function" ? WeakMap : Map)();
function Sa(e) {
  var t = Ei.get(e);
  return t === void 0 && (t = /* @__PURE__ */ new Map(), Ei.set(e, t)), t;
}
function Ct(e) {
  var t = e, n = e;
  if (e.alternate) for (; t.return; ) t = t.return;
  else {
    e = t;
    do
      t = e, t.effectTag & 1026 && (n = t.return), e = t.return;
    while (e);
  }
  return t.tag === 3 ? n : null;
}
function su(e) {
  if (e.tag === 13) {
    var t = e.memoizedState;
    if (t === null && (e = e.alternate, e !== null && (t = e.memoizedState)), t !== null) return t.dehydrated;
  }
  return null;
}
function Ci(e) {
  if (Ct(e) !== e) throw Error(h(188));
}
function Sc(e) {
  var t = e.alternate;
  if (!t) {
    if (t = Ct(e), t === null) throw Error(h(188));
    return t !== e ? null : e;
  }
  for (var n = e, r = t; ; ) {
    var l = n.return;
    if (l === null) break;
    var a = l.alternate;
    if (a === null) {
      if (r = l.return, r !== null) {
        n = r;
        continue;
      }
      break;
    }
    if (l.child === a.child) {
      for (a = l.child; a; ) {
        if (a === n) return Ci(l), e;
        if (a === r) return Ci(l), t;
        a = a.sibling;
      }
      throw Error(h(188));
    }
    if (n.return !== r.return) n = l, r = a;
    else {
      for (var o = !1, i = l.child; i; ) {
        if (i === n) {
          o = !0, n = l, r = a;
          break;
        }
        if (i === r) {
          o = !0, r = l, n = a;
          break;
        }
        i = i.sibling;
      }
      if (!o) {
        for (i = a.child; i; ) {
          if (i === n) {
            o = !0, n = a, r = l;
            break;
          }
          if (i === r) {
            o = !0, r = a, n = l;
            break;
          }
          i = i.sibling;
        }
        if (!o) throw Error(h(189));
      }
    }
    if (n.alternate !== r) throw Error(h(190));
  }
  if (n.tag !== 3) throw Error(h(188));
  return n.stateNode.current === n ? e : t;
}
function cu(e) {
  if (e = Sc(e), !e) return null;
  for (var t = e; ; ) {
    if (t.tag === 5 || t.tag === 6) return t;
    if (t.child) t.child.return = t, t = t.child;
    else {
      if (t === e) break;
      for (; !t.sibling; ) {
        if (!t.return || t.return === e) return null;
        t = t.return;
      }
      t.sibling.return = t.return, t = t.sibling;
    }
  }
  return null;
}
function At(e, t) {
  if (t == null) throw Error(h(30));
  return e == null ? t : Array.isArray(e) ? Array.isArray(t) ? (e.push.apply(e, t), e) : (e.push(t), e) : Array.isArray(t) ? [e].concat(t) : [e, t];
}
function Ta(e, t, n) {
  Array.isArray(e) ? e.forEach(t, n) : e && t.call(n, e);
}
var Jt = null;
function Tc(e) {
  if (e) {
    var t = e._dispatchListeners, n = e._dispatchInstances;
    if (Array.isArray(t)) for (var r = 0; r < t.length && !e.isPropagationStopped(); r++) ui(e, t[r], n[r]);
    else t && ui(e, t, n);
    e._dispatchListeners = null, e._dispatchInstances = null, e.isPersistent() || e.constructor.release(e);
  }
}
function Ur(e) {
  if (e !== null && (Jt = At(Jt, e)), e = Jt, Jt = null, e) {
    if (Ta(e, Tc), Jt) throw Error(h(95));
    if (fr) throw e = yl, fr = !1, yl = null, e;
  }
}
function Na(e) {
  return e = e.target || e.srcElement || window, e.correspondingUseElement && (e = e.correspondingUseElement), e.nodeType === 3 ? e.parentNode : e;
}
function fu(e) {
  if (!et) return !1;
  e = "on" + e;
  var t = e in document;
  return t || (t = document.createElement("div"), t.setAttribute(e, "return;"), t = typeof t[e] == "function"), t;
}
var mr = [];
function du(e) {
  e.topLevelType = null, e.nativeEvent = null, e.targetInst = null, e.ancestors.length = 0, 10 > mr.length && mr.push(e);
}
function pu(e, t, n, r) {
  if (mr.length) {
    var l = mr.pop();
    return l.topLevelType = e, l.eventSystemFlags = r, l.nativeEvent = t, l.targetInst = n, l;
  }
  return { topLevelType: e, eventSystemFlags: r, nativeEvent: t, targetInst: n, ancestors: [] };
}
function mu(e) {
  var t = e.targetInst, n = t;
  do {
    if (!n) {
      e.ancestors.push(n);
      break;
    }
    var r = n;
    if (r.tag === 3) r = r.stateNode.containerInfo;
    else {
      for (; r.return; ) r = r.return;
      r = r.tag !== 3 ? null : r.stateNode.containerInfo;
    }
    if (!r) break;
    t = n.tag, t !== 5 && t !== 6 || e.ancestors.push(n), n = _n(r);
  } while (n);
  for (n = 0; n < e.ancestors.length; n++) {
    t = e.ancestors[n];
    var l = Na(e.nativeEvent);
    r = e.topLevelType;
    var a = e.nativeEvent, o = e.eventSystemFlags;
    n === 0 && (o |= 64);
    for (var i = null, s = 0; s < pr.length; s++) {
      var d = pr[s];
      d && (d = d.extractEvents(r, t, a, l, o)) && (i = At(i, d));
    }
    Ur(i);
  }
}
function _l(e, t, n) {
  if (!n.has(e)) {
    switch (e) {
      case "scroll":
        ln(t, "scroll", !0);
        break;
      case "focus":
      case "blur":
        ln(t, "focus", !0), ln(t, "blur", !0), n.set("blur", null), n.set("focus", null);
        break;
      case "cancel":
      case "close":
        fu(e) && ln(t, e, !0);
        break;
      case "invalid":
      case "submit":
      case "reset":
        break;
      default:
        rn.indexOf(e) === -1 && z(e, t);
    }
    n.set(e, null);
  }
}
var hu, Pa, vu, Ol = !1, Ce = [], We = null, Qe = null, Ke = null, vn = /* @__PURE__ */ new Map(), gn = /* @__PURE__ */ new Map(), Zt = [], Il = "mousedown mouseup touchcancel touchend touchstart auxclick dblclick pointercancel pointerdown pointerup dragend dragstart drop compositionend compositionstart keydown keypress keyup input textInput close cancel copy cut paste click change contextmenu reset submit".split(" "), Nc = "focus blur dragenter dragleave mouseover mouseout pointerover pointerout gotpointercapture lostpointercapture".split(" ");
function Pc(e, t) {
  var n = Sa(t);
  Il.forEach(function(r) {
    _l(r, t, n);
  }), Nc.forEach(function(r) {
    _l(r, t, n);
  });
}
function Rl(e, t, n, r, l) {
  return { blockedOn: e, topLevelType: t, eventSystemFlags: n | 32, nativeEvent: l, container: r };
}
function wi(e, t) {
  switch (e) {
    case "focus":
    case "blur":
      We = null;
      break;
    case "dragenter":
    case "dragleave":
      Qe = null;
      break;
    case "mouseover":
    case "mouseout":
      Ke = null;
      break;
    case "pointerover":
    case "pointerout":
      vn.delete(t.pointerId);
      break;
    case "gotpointercapture":
    case "lostpointercapture":
      gn.delete(t.pointerId);
  }
}
function qt(e, t, n, r, l, a) {
  return e === null || e.nativeEvent !== a ? (e = Rl(t, n, r, l, a), t !== null && (t = On(t), t !== null && Pa(t)), e) : (e.eventSystemFlags |= r, e);
}
function _c(e, t, n, r, l) {
  switch (t) {
    case "focus":
      return We = qt(We, e, t, n, r, l), !0;
    case "dragenter":
      return Qe = qt(Qe, e, t, n, r, l), !0;
    case "mouseover":
      return Ke = qt(Ke, e, t, n, r, l), !0;
    case "pointerover":
      var a = l.pointerId;
      return vn.set(a, qt(vn.get(a) || null, e, t, n, r, l)), !0;
    case "gotpointercapture":
      return a = l.pointerId, gn.set(a, qt(gn.get(a) || null, e, t, n, r, l)), !0;
  }
  return !1;
}
function Oc(e) {
  var t = _n(e.target);
  if (t !== null) {
    var n = Ct(t);
    if (n !== null) {
      if (t = n.tag, t === 13) {
        if (t = su(n), t !== null) {
          e.blockedOn = t, W.unstable_runWithPriority(e.priority, function() {
            vu(n);
          });
          return;
        }
      } else if (t === 3 && n.stateNode.hydrate) {
        e.blockedOn = n.tag === 3 ? n.stateNode.containerInfo : null;
        return;
      }
    }
  }
  e.blockedOn = null;
}
function Gn(e) {
  if (e.blockedOn !== null) return !1;
  var t = Ia(e.topLevelType, e.eventSystemFlags, e.container, e.nativeEvent);
  if (t !== null) {
    var n = On(t);
    return n !== null && Pa(n), e.blockedOn = t, !1;
  }
  return !0;
}
function ki(e, t, n) {
  Gn(e) && n.delete(t);
}
function Ic() {
  for (Ol = !1; 0 < Ce.length; ) {
    var e = Ce[0];
    if (e.blockedOn !== null) {
      e = On(e.blockedOn), e !== null && hu(e);
      break;
    }
    var t = Ia(e.topLevelType, e.eventSystemFlags, e.container, e.nativeEvent);
    t !== null ? e.blockedOn = t : Ce.shift();
  }
  We !== null && Gn(We) && (We = null), Qe !== null && Gn(Qe) && (Qe = null), Ke !== null && Gn(Ke) && (Ke = null), vn.forEach(ki), gn.forEach(ki);
}
function bt(e, t) {
  e.blockedOn === t && (e.blockedOn = null, Ol || (Ol = !0, W.unstable_scheduleCallback(W.unstable_NormalPriority, Ic)));
}
function gu(e) {
  function t(l) {
    return bt(l, e);
  }
  if (0 < Ce.length) {
    bt(Ce[0], e);
    for (var n = 1; n < Ce.length; n++) {
      var r = Ce[n];
      r.blockedOn === e && (r.blockedOn = null);
    }
  }
  for (We !== null && bt(We, e), Qe !== null && bt(Qe, e), Ke !== null && bt(Ke, e), vn.forEach(t), gn.forEach(t), n = 0; n < Zt.length; n++) r = Zt[n], r.blockedOn === e && (r.blockedOn = null);
  for (; 0 < Zt.length && (n = Zt[0], n.blockedOn === null); ) Oc(n), n.blockedOn === null && Zt.shift();
}
var yu = {}, Eu = /* @__PURE__ */ new Map(), _a = /* @__PURE__ */ new Map(), Rc = [
  "abort",
  "abort",
  au,
  "animationEnd",
  iu,
  "animationIteration",
  ou,
  "animationStart",
  "canplay",
  "canPlay",
  "canplaythrough",
  "canPlayThrough",
  "durationchange",
  "durationChange",
  "emptied",
  "emptied",
  "encrypted",
  "encrypted",
  "ended",
  "ended",
  "error",
  "error",
  "gotpointercapture",
  "gotPointerCapture",
  "load",
  "load",
  "loadeddata",
  "loadedData",
  "loadedmetadata",
  "loadedMetadata",
  "loadstart",
  "loadStart",
  "lostpointercapture",
  "lostPointerCapture",
  "playing",
  "playing",
  "progress",
  "progress",
  "seeking",
  "seeking",
  "stalled",
  "stalled",
  "suspend",
  "suspend",
  "timeupdate",
  "timeUpdate",
  uu,
  "transitionEnd",
  "waiting",
  "waiting"
];
function Oa(e, t) {
  for (var n = 0; n < e.length; n += 2) {
    var r = e[n], l = e[n + 1], a = "on" + (l[0].toUpperCase() + l.slice(1));
    a = { phasedRegistrationNames: { bubbled: a, captured: a + "Capture" }, dependencies: [r], eventPriority: t }, _a.set(r, t), Eu.set(r, a), yu[l] = a;
  }
}
Oa("blur blur cancel cancel click click close close contextmenu contextMenu copy copy cut cut auxclick auxClick dblclick doubleClick dragend dragEnd dragstart dragStart drop drop focus focus input input invalid invalid keydown keyDown keypress keyPress keyup keyUp mousedown mouseDown mouseup mouseUp paste paste pause pause play play pointercancel pointerCancel pointerdown pointerDown pointerup pointerUp ratechange rateChange reset reset seeked seeked submit submit touchcancel touchCancel touchend touchEnd touchstart touchStart volumechange volumeChange".split(" "), 0);
Oa("drag drag dragenter dragEnter dragexit dragExit dragleave dragLeave dragover dragOver mousemove mouseMove mouseout mouseOut mouseover mouseOver pointermove pointerMove pointerout pointerOut pointerover pointerOver scroll scroll toggle toggle touchmove touchMove wheel wheel".split(" "), 1);
Oa(Rc, 2);
for (var xi = "change selectionchange textInput compositionstart compositionend compositionupdate".split(" "), nl = 0; nl < xi.length; nl++) _a.set(xi[nl], 0);
var Mc = W.unstable_UserBlockingPriority, Dc = W.unstable_runWithPriority, Jn = !0;
function z(e, t) {
  ln(t, e, !1);
}
function ln(e, t, n) {
  var r = _a.get(t);
  switch (r === void 0 ? 2 : r) {
    case 0:
      r = Fc.bind(null, t, 1, e);
      break;
    case 1:
      r = zc.bind(null, t, 1, e);
      break;
    default:
      r = Ar.bind(null, t, 1, e);
  }
  n ? e.addEventListener(t, r, !0) : e.addEventListener(t, r, !1);
}
function Fc(e, t, n, r) {
  it || va();
  var l = Ar, a = it;
  it = !0;
  try {
    $o(l, e, t, n, r);
  } finally {
    (it = a) || ga();
  }
}
function zc(e, t, n, r) {
  Dc(Mc, Ar.bind(null, e, t, n, r));
}
function Ar(e, t, n, r) {
  if (Jn) if (0 < Ce.length && -1 < Il.indexOf(e)) e = Rl(null, e, t, n, r), Ce.push(e);
  else {
    var l = Ia(e, t, n, r);
    if (l === null) wi(e, r);
    else if (-1 < Il.indexOf(e)) e = Rl(l, e, t, n, r), Ce.push(e);
    else if (!_c(l, e, t, n, r)) {
      wi(e, r), e = pu(e, r, null, t);
      try {
        Qo(mu, e);
      } finally {
        du(e);
      }
    }
  }
}
function Ia(e, t, n, r) {
  if (n = Na(r), n = _n(n), n !== null) {
    var l = Ct(n);
    if (l === null) n = null;
    else {
      var a = l.tag;
      if (a === 13) {
        if (n = su(l), n !== null) return n;
        n = null;
      } else if (a === 3) {
        if (l.stateNode.hydrate) return l.tag === 3 ? l.stateNode.containerInfo : null;
        n = null;
      } else l !== n && (n = null);
    }
  }
  e = pu(e, r, n, t);
  try {
    Qo(mu, e);
  } finally {
    du(e);
  }
  return null;
}
var un = {
  animationIterationCount: !0,
  borderImageOutset: !0,
  borderImageSlice: !0,
  borderImageWidth: !0,
  boxFlex: !0,
  boxFlexGroup: !0,
  boxOrdinalGroup: !0,
  columnCount: !0,
  columns: !0,
  flex: !0,
  flexGrow: !0,
  flexPositive: !0,
  flexShrink: !0,
  flexNegative: !0,
  flexOrder: !0,
  gridArea: !0,
  gridRow: !0,
  gridRowEnd: !0,
  gridRowSpan: !0,
  gridRowStart: !0,
  gridColumn: !0,
  gridColumnEnd: !0,
  gridColumnSpan: !0,
  gridColumnStart: !0,
  fontWeight: !0,
  lineClamp: !0,
  lineHeight: !0,
  opacity: !0,
  order: !0,
  orphans: !0,
  tabSize: !0,
  widows: !0,
  zIndex: !0,
  zoom: !0,
  fillOpacity: !0,
  floodOpacity: !0,
  stopOpacity: !0,
  strokeDasharray: !0,
  strokeDashoffset: !0,
  strokeMiterlimit: !0,
  strokeOpacity: !0,
  strokeWidth: !0
}, Lc = ["Webkit", "ms", "Moz", "O"];
Object.keys(un).forEach(function(e) {
  Lc.forEach(function(t) {
    t = t + e.charAt(0).toUpperCase() + e.substring(1), un[t] = un[e];
  });
});
function Cu(e, t, n) {
  return t == null || typeof t == "boolean" || t === "" ? "" : n || typeof t != "number" || t === 0 || un.hasOwnProperty(e) && un[e] ? ("" + t).trim() : t + "px";
}
function wu(e, t) {
  e = e.style;
  for (var n in t) if (t.hasOwnProperty(n)) {
    var r = n.indexOf("--") === 0, l = Cu(n, t[n], r);
    n === "float" && (n = "cssFloat"), r ? e.setProperty(n, l) : e[n] = l;
  }
}
var jc = Z({ menuitem: !0 }, { area: !0, base: !0, br: !0, col: !0, embed: !0, hr: !0, img: !0, input: !0, keygen: !0, link: !0, meta: !0, param: !0, source: !0, track: !0, wbr: !0 });
function Ml(e, t) {
  if (t) {
    if (jc[e] && (t.children != null || t.dangerouslySetInnerHTML != null)) throw Error(h(137, e, ""));
    if (t.dangerouslySetInnerHTML != null) {
      if (t.children != null) throw Error(h(60));
      if (!(typeof t.dangerouslySetInnerHTML == "object" && "__html" in t.dangerouslySetInnerHTML)) throw Error(h(61));
    }
    if (t.style != null && typeof t.style != "object") throw Error(h(62, ""));
  }
}
function Dl(e, t) {
  if (e.indexOf("-") === -1) return typeof t.is == "string";
  switch (e) {
    case "annotation-xml":
    case "color-profile":
    case "font-face":
    case "font-face-src":
    case "font-face-uri":
    case "font-face-format":
    case "font-face-name":
    case "missing-glyph":
      return !1;
    default:
      return !0;
  }
}
var Si = tu.html;
function _e(e, t) {
  e = e.nodeType === 9 || e.nodeType === 11 ? e : e.ownerDocument;
  var n = Sa(e);
  t = ma[t];
  for (var r = 0; r < t.length; r++) _l(t[r], e, n);
}
function hr() {
}
function Fl(e) {
  if (e = e || (typeof document < "u" ? document : void 0), typeof e > "u") return null;
  try {
    return e.activeElement || e.body;
  } catch {
    return e.body;
  }
}
function Ti(e) {
  for (; e && e.firstChild; ) e = e.firstChild;
  return e;
}
function Ni(e, t) {
  var n = Ti(e);
  e = 0;
  for (var r; n; ) {
    if (n.nodeType === 3) {
      if (r = e + n.textContent.length, e <= t && r >= t) return { node: n, offset: t - e };
      e = r;
    }
    e: {
      for (; n; ) {
        if (n.nextSibling) {
          n = n.nextSibling;
          break e;
        }
        n = n.parentNode;
      }
      n = void 0;
    }
    n = Ti(n);
  }
}
function ku(e, t) {
  return e && t ? e === t ? !0 : e && e.nodeType === 3 ? !1 : t && t.nodeType === 3 ? ku(e, t.parentNode) : "contains" in e ? e.contains(t) : e.compareDocumentPosition ? !!(e.compareDocumentPosition(t) & 16) : !1 : !1;
}
function Pi() {
  for (var e = window, t = Fl(); t instanceof e.HTMLIFrameElement; ) {
    try {
      var n = typeof t.contentWindow.location.href == "string";
    } catch {
      n = !1;
    }
    if (n) e = t.contentWindow;
    else break;
    t = Fl(e.document);
  }
  return t;
}
function zl(e) {
  var t = e && e.nodeName && e.nodeName.toLowerCase();
  return t && (t === "input" && (e.type === "text" || e.type === "search" || e.type === "tel" || e.type === "url" || e.type === "password") || t === "textarea" || e.contentEditable === "true");
}
var xu = "$", Su = "/$", Ra = "$?", Ma = "$!", rl = null, ll = null;
function Tu(e, t) {
  switch (e) {
    case "button":
    case "input":
    case "select":
    case "textarea":
      return !!t.autoFocus;
  }
  return !1;
}
function Ll(e, t) {
  return e === "textarea" || e === "option" || e === "noscript" || typeof t.children == "string" || typeof t.children == "number" || typeof t.dangerouslySetInnerHTML == "object" && t.dangerouslySetInnerHTML !== null && t.dangerouslySetInnerHTML.__html != null;
}
var al = typeof setTimeout == "function" ? setTimeout : void 0, Uc = typeof clearTimeout == "function" ? clearTimeout : void 0;
function Ft(e) {
  for (; e != null; e = e.nextSibling) {
    var t = e.nodeType;
    if (t === 1 || t === 3) break;
  }
  return e;
}
function _i(e) {
  e = e.previousSibling;
  for (var t = 0; e; ) {
    if (e.nodeType === 8) {
      var n = e.data;
      if (n === xu || n === Ma || n === Ra) {
        if (t === 0) return e;
        t--;
      } else n === Su && t++;
    }
    e = e.previousSibling;
  }
  return null;
}
var Da = Math.random().toString(36).slice(2), Ae = "__reactInternalInstance$" + Da, vr = "__reactEventHandlers$" + Da, Pn = "__reactContainere$" + Da;
function _n(e) {
  var t = e[Ae];
  if (t) return t;
  for (var n = e.parentNode; n; ) {
    if (t = n[Pn] || n[Ae]) {
      if (n = t.alternate, t.child !== null || n !== null && n.child !== null) for (e = _i(e); e !== null; ) {
        if (n = e[Ae]) return n;
        e = _i(e);
      }
      return t;
    }
    e = n, n = e.parentNode;
  }
  return null;
}
function On(e) {
  return e = e[Ae] || e[Pn], !e || e.tag !== 5 && e.tag !== 6 && e.tag !== 13 && e.tag !== 3 ? null : e;
}
function vt(e) {
  if (e.tag === 5 || e.tag === 6) return e.stateNode;
  throw Error(h(33));
}
function Fa(e) {
  return e[vr] || null;
}
function Oe(e) {
  do
    e = e.return;
  while (e && e.tag !== 5);
  return e || null;
}
function Nu(e, t) {
  var n = e.stateNode;
  if (!n) return null;
  var r = pa(n);
  if (!r) return null;
  n = r[t];
  e: switch (t) {
    case "onClick":
    case "onClickCapture":
    case "onDoubleClick":
    case "onDoubleClickCapture":
    case "onMouseDown":
    case "onMouseDownCapture":
    case "onMouseMove":
    case "onMouseMoveCapture":
    case "onMouseUp":
    case "onMouseUpCapture":
    case "onMouseEnter":
      (r = !r.disabled) || (e = e.type, r = !(e === "button" || e === "input" || e === "select" || e === "textarea")), e = !r;
      break e;
    default:
      e = !1;
  }
  if (e) return null;
  if (n && typeof n != "function") throw Error(h(
    231,
    t,
    typeof n
  ));
  return n;
}
function Oi(e, t, n) {
  (t = Nu(e, n.dispatchConfig.phasedRegistrationNames[t])) && (n._dispatchListeners = At(n._dispatchListeners, t), n._dispatchInstances = At(n._dispatchInstances, e));
}
function Ac(e) {
  if (e && e.dispatchConfig.phasedRegistrationNames) {
    for (var t = e._targetInst, n = []; t; ) n.push(t), t = Oe(t);
    for (t = n.length; 0 < t--; ) Oi(n[t], "captured", e);
    for (t = 0; t < n.length; t++) Oi(n[t], "bubbled", e);
  }
}
function jl(e, t, n) {
  e && n && n.dispatchConfig.registrationName && (t = Nu(e, n.dispatchConfig.registrationName)) && (n._dispatchListeners = At(n._dispatchListeners, t), n._dispatchInstances = At(n._dispatchInstances, e));
}
function Vc(e) {
  e && e.dispatchConfig.registrationName && jl(e._targetInst, null, e);
}
function Vt(e) {
  Ta(e, Ac);
}
var Ve = null, za = null, Zn = null;
function Pu() {
  if (Zn) return Zn;
  var e, t = za, n = t.length, r, l = "value" in Ve ? Ve.value : Ve.textContent, a = l.length;
  for (e = 0; e < n && t[e] === l[e]; e++) ;
  var o = n - e;
  for (r = 1; r <= o && t[n - r] === l[a - r]; r++) ;
  return Zn = l.slice(e, 1 < r ? 1 - r : void 0);
}
function qn() {
  return !0;
}
function gr() {
  return !1;
}
function ce(e, t, n, r) {
  this.dispatchConfig = e, this._targetInst = t, this.nativeEvent = n, e = this.constructor.Interface;
  for (var l in e) e.hasOwnProperty(l) && ((t = e[l]) ? this[l] = t(n) : l === "target" ? this.target = r : this[l] = n[l]);
  return this.isDefaultPrevented = (n.defaultPrevented != null ? n.defaultPrevented : n.returnValue === !1) ? qn : gr, this.isPropagationStopped = gr, this;
}
Z(ce.prototype, { preventDefault: function() {
  this.defaultPrevented = !0;
  var e = this.nativeEvent;
  e && (e.preventDefault ? e.preventDefault() : typeof e.returnValue != "unknown" && (e.returnValue = !1), this.isDefaultPrevented = qn);
}, stopPropagation: function() {
  var e = this.nativeEvent;
  e && (e.stopPropagation ? e.stopPropagation() : typeof e.cancelBubble != "unknown" && (e.cancelBubble = !0), this.isPropagationStopped = qn);
}, persist: function() {
  this.isPersistent = qn;
}, isPersistent: gr, destructor: function() {
  var e = this.constructor.Interface, t;
  for (t in e) this[t] = null;
  this.nativeEvent = this._targetInst = this.dispatchConfig = null, this.isPropagationStopped = this.isDefaultPrevented = gr, this._dispatchInstances = this._dispatchListeners = null;
} });
ce.Interface = { type: null, target: null, currentTarget: function() {
  return null;
}, eventPhase: null, bubbles: null, cancelable: null, timeStamp: function(e) {
  return e.timeStamp || Date.now();
}, defaultPrevented: null, isTrusted: null };
ce.extend = function(e) {
  function t() {
  }
  function n() {
    return r.apply(this, arguments);
  }
  var r = this;
  t.prototype = r.prototype;
  var l = new t();
  return Z(l, n.prototype), n.prototype = l, n.prototype.constructor = n, n.Interface = Z({}, r.Interface, e), n.extend = r.extend, _u(n), n;
};
_u(ce);
function Hc(e, t, n, r) {
  if (this.eventPool.length) {
    var l = this.eventPool.pop();
    return this.call(l, e, t, n, r), l;
  }
  return new this(e, t, n, r);
}
function Bc(e) {
  if (!(e instanceof this)) throw Error(h(279));
  e.destructor(), 10 > this.eventPool.length && this.eventPool.push(e);
}
function _u(e) {
  e.eventPool = [], e.getPooled = Hc, e.release = Bc;
}
var $c = ce.extend({ data: null }), Wc = ce.extend({ data: null }), Qc = [9, 13, 27, 32], La = et && "CompositionEvent" in window, sn = null;
et && "documentMode" in document && (sn = document.documentMode);
var Kc = et && "TextEvent" in window && !sn, Ou = et && (!La || sn && 8 < sn && 11 >= sn), Ii = " ", Pe = { beforeInput: { phasedRegistrationNames: { bubbled: "onBeforeInput", captured: "onBeforeInputCapture" }, dependencies: ["compositionend", "keypress", "textInput", "paste"] }, compositionEnd: { phasedRegistrationNames: { bubbled: "onCompositionEnd", captured: "onCompositionEndCapture" }, dependencies: "blur compositionend keydown keypress keyup mousedown".split(" ") }, compositionStart: { phasedRegistrationNames: {
  bubbled: "onCompositionStart",
  captured: "onCompositionStartCapture"
}, dependencies: "blur compositionstart keydown keypress keyup mousedown".split(" ") }, compositionUpdate: { phasedRegistrationNames: { bubbled: "onCompositionUpdate", captured: "onCompositionUpdateCapture" }, dependencies: "blur compositionupdate keydown keypress keyup mousedown".split(" ") } }, Ri = !1;
function Iu(e, t) {
  switch (e) {
    case "keyup":
      return Qc.indexOf(t.keyCode) !== -1;
    case "keydown":
      return t.keyCode !== 229;
    case "keypress":
    case "mousedown":
    case "blur":
      return !0;
    default:
      return !1;
  }
}
function Ru(e) {
  return e = e.detail, typeof e == "object" && "data" in e ? e.data : null;
}
var Pt = !1;
function Yc(e, t) {
  switch (e) {
    case "compositionend":
      return Ru(t);
    case "keypress":
      return t.which !== 32 ? null : (Ri = !0, Ii);
    case "textInput":
      return e = t.data, e === Ii && Ri ? null : e;
    default:
      return null;
  }
}
function Xc(e, t) {
  if (Pt) return e === "compositionend" || !La && Iu(e, t) ? (e = Pu(), Zn = za = Ve = null, Pt = !1, e) : null;
  switch (e) {
    case "paste":
      return null;
    case "keypress":
      if (!(t.ctrlKey || t.altKey || t.metaKey) || t.ctrlKey && t.altKey) {
        if (t.char && 1 < t.char.length) return t.char;
        if (t.which) return String.fromCharCode(t.which);
      }
      return null;
    case "compositionend":
      return Ou && t.locale !== "ko" ? null : t.data;
    default:
      return null;
  }
}
var Gc = { eventTypes: Pe, extractEvents: function(e, t, n, r) {
  var l;
  if (La) e: {
    switch (e) {
      case "compositionstart":
        var a = Pe.compositionStart;
        break e;
      case "compositionend":
        a = Pe.compositionEnd;
        break e;
      case "compositionupdate":
        a = Pe.compositionUpdate;
        break e;
    }
    a = void 0;
  }
  else Pt ? Iu(e, n) && (a = Pe.compositionEnd) : e === "keydown" && n.keyCode === 229 && (a = Pe.compositionStart);
  return a ? (Ou && n.locale !== "ko" && (Pt || a !== Pe.compositionStart ? a === Pe.compositionEnd && Pt && (l = Pu()) : (Ve = r, za = "value" in Ve ? Ve.value : Ve.textContent, Pt = !0)), a = $c.getPooled(
    a,
    t,
    n,
    r
  ), l ? a.data = l : (l = Ru(n), l !== null && (a.data = l)), Vt(a), l = a) : l = null, (e = Kc ? Yc(e, n) : Xc(e, n)) ? (t = Wc.getPooled(Pe.beforeInput, t, n, r), t.data = e, Vt(t)) : t = null, l === null ? t : t === null ? l : [l, t];
} }, Jc = { color: !0, date: !0, datetime: !0, "datetime-local": !0, email: !0, month: !0, number: !0, password: !0, range: !0, search: !0, tel: !0, text: !0, time: !0, url: !0, week: !0 };
function Mu(e) {
  var t = e && e.nodeName && e.nodeName.toLowerCase();
  return t === "input" ? !!Jc[e.type] : t === "textarea";
}
var Du = { change: { phasedRegistrationNames: { bubbled: "onChange", captured: "onChangeCapture" }, dependencies: "blur change click focus input keydown keyup selectionchange".split(" ") } };
function Fu(e, t, n) {
  return e = ce.getPooled(Du.change, e, t, n), e.type = "change", Ho(n), Vt(e), e;
}
var cn = null, yn = null;
function Zc(e) {
  Ur(e);
}
function Vr(e) {
  var t = vt(e);
  if (qo(t)) return e;
}
function qc(e, t) {
  if (e === "change") return t;
}
var Ul = !1;
et && (Ul = fu("input") && (!document.documentMode || 9 < document.documentMode));
function Mi() {
  cn && (cn.detachEvent("onpropertychange", zu), yn = cn = null);
}
function zu(e) {
  if (e.propertyName === "value" && Vr(yn)) if (e = Fu(yn, e, Na(e)), it) Ur(e);
  else {
    it = !0;
    try {
      ha(Zc, e);
    } finally {
      it = !1, ga();
    }
  }
}
function bc(e, t, n) {
  e === "focus" ? (Mi(), cn = t, yn = n, cn.attachEvent("onpropertychange", zu)) : e === "blur" && Mi();
}
function ef(e) {
  if (e === "selectionchange" || e === "keyup" || e === "keydown") return Vr(yn);
}
function tf(e, t) {
  if (e === "click") return Vr(t);
}
function nf(e, t) {
  if (e === "input" || e === "change") return Vr(t);
}
var rf = { eventTypes: Du, _isInputEventSupported: Ul, extractEvents: function(e, t, n, r) {
  var l = t ? vt(t) : window, a = l.nodeName && l.nodeName.toLowerCase();
  if (a === "select" || a === "input" && l.type === "file") var o = qc;
  else if (Mu(l)) if (Ul) o = nf;
  else {
    o = ef;
    var i = bc;
  }
  else (a = l.nodeName) && a.toLowerCase() === "input" && (l.type === "checkbox" || l.type === "radio") && (o = tf);
  if (o && (o = o(e, t))) return Fu(o, n, r);
  i && i(e, l, t), e === "blur" && (e = l._wrapperState) && e.controlled && l.type === "number" && Sl(l, "number", l.value);
} }, In = ce.extend({ view: null, detail: null }), lf = { Alt: "altKey", Control: "ctrlKey", Meta: "metaKey", Shift: "shiftKey" };
function af(e) {
  var t = this.nativeEvent;
  return t.getModifierState ? t.getModifierState(e) : (e = lf[e]) ? !!t[e] : !1;
}
function ja() {
  return af;
}
var Di = 0, Fi = 0, zi = !1, Li = !1, Rn = In.extend({ screenX: null, screenY: null, clientX: null, clientY: null, pageX: null, pageY: null, ctrlKey: null, shiftKey: null, altKey: null, metaKey: null, getModifierState: ja, button: null, buttons: null, relatedTarget: function(e) {
  return e.relatedTarget || (e.fromElement === e.srcElement ? e.toElement : e.fromElement);
}, movementX: function(e) {
  if ("movementX" in e) return e.movementX;
  var t = Di;
  return Di = e.screenX, zi ? e.type === "mousemove" ? e.screenX - t : 0 : (zi = !0, 0);
}, movementY: function(e) {
  if ("movementY" in e) return e.movementY;
  var t = Fi;
  return Fi = e.screenY, Li ? e.type === "mousemove" ? e.screenY - t : 0 : (Li = !0, 0);
} }), Lu = Rn.extend({ pointerId: null, width: null, height: null, pressure: null, tangentialPressure: null, tiltX: null, tiltY: null, twist: null, pointerType: null, isPrimary: null }), en = { mouseEnter: { registrationName: "onMouseEnter", dependencies: ["mouseout", "mouseover"] }, mouseLeave: { registrationName: "onMouseLeave", dependencies: ["mouseout", "mouseover"] }, pointerEnter: { registrationName: "onPointerEnter", dependencies: ["pointerout", "pointerover"] }, pointerLeave: {
  registrationName: "onPointerLeave",
  dependencies: ["pointerout", "pointerover"]
} }, of = { eventTypes: en, extractEvents: function(e, t, n, r, l) {
  var a = e === "mouseover" || e === "pointerover", o = e === "mouseout" || e === "pointerout";
  if (a && !(l & 32) && (n.relatedTarget || n.fromElement) || !o && !a) return null;
  if (a = r.window === r ? r : (a = r.ownerDocument) ? a.defaultView || a.parentWindow : window, o) {
    if (o = t, t = (t = n.relatedTarget || n.toElement) ? _n(t) : null, t !== null) {
      var i = Ct(t);
      (t !== i || t.tag !== 5 && t.tag !== 6) && (t = null);
    }
  } else o = null;
  if (o === t) return null;
  if (e === "mouseout" || e === "mouseover")
    var s = Rn, d = en.mouseLeave, v = en.mouseEnter, E = "mouse";
  else (e === "pointerout" || e === "pointerover") && (s = Lu, d = en.pointerLeave, v = en.pointerEnter, E = "pointer");
  if (e = o == null ? a : vt(o), a = t == null ? a : vt(t), d = s.getPooled(d, o, n, r), d.type = E + "leave", d.target = e, d.relatedTarget = a, n = s.getPooled(v, t, n, r), n.type = E + "enter", n.target = a, n.relatedTarget = e, r = o, E = t, r && E) e: {
    for (s = r, v = E, o = 0, e = s; e; e = Oe(e)) o++;
    for (e = 0, t = v; t; t = Oe(t)) e++;
    for (; 0 < o - e; ) s = Oe(s), o--;
    for (; 0 < e - o; ) v = Oe(v), e--;
    for (; o--; ) {
      if (s === v || s === v.alternate) break e;
      s = Oe(s), v = Oe(v);
    }
    s = null;
  }
  else s = null;
  for (v = s, s = []; r && r !== v && (o = r.alternate, !(o !== null && o === v)); )
    s.push(r), r = Oe(r);
  for (r = []; E && E !== v && (o = E.alternate, !(o !== null && o === v)); )
    r.push(E), E = Oe(E);
  for (E = 0; E < s.length; E++) jl(s[E], "bubbled", d);
  for (E = r.length; 0 < E--; ) jl(r[E], "captured", n);
  return l & 64 ? [d, n] : [d];
} };
function uf(e, t) {
  return e === t && (e !== 0 || 1 / e === 1 / t) || e !== e && t !== t;
}
var gt = typeof Object.is == "function" ? Object.is : uf, sf = Object.prototype.hasOwnProperty;
function En(e, t) {
  if (gt(e, t)) return !0;
  if (typeof e != "object" || e === null || typeof t != "object" || t === null) return !1;
  var n = Object.keys(e), r = Object.keys(t);
  if (n.length !== r.length) return !1;
  for (r = 0; r < n.length; r++) if (!sf.call(t, n[r]) || !gt(e[n[r]], t[n[r]])) return !1;
  return !0;
}
var cf = et && "documentMode" in document && 11 >= document.documentMode, ju = { select: { phasedRegistrationNames: { bubbled: "onSelect", captured: "onSelectCapture" }, dependencies: "blur contextmenu dragend focus keydown keyup mousedown mouseup selectionchange".split(" ") } }, _t = null, Al = null, fn = null, Vl = !1;
function ji(e, t) {
  var n = t.window === t ? t.document : t.nodeType === 9 ? t : t.ownerDocument;
  return Vl || _t == null || _t !== Fl(n) ? null : (n = _t, "selectionStart" in n && zl(n) ? n = { start: n.selectionStart, end: n.selectionEnd } : (n = (n.ownerDocument && n.ownerDocument.defaultView || window).getSelection(), n = { anchorNode: n.anchorNode, anchorOffset: n.anchorOffset, focusNode: n.focusNode, focusOffset: n.focusOffset }), fn && En(fn, n) ? null : (fn = n, e = ce.getPooled(ju.select, Al, e, t), e.type = "select", e.target = _t, Vt(e), e));
}
var ff = { eventTypes: ju, extractEvents: function(e, t, n, r, l, a) {
  if (l = a || (r.window === r ? r.document : r.nodeType === 9 ? r : r.ownerDocument), !(a = !l)) {
    e: {
      l = Sa(l), a = ma.onSelect;
      for (var o = 0; o < a.length; o++) if (!l.has(a[o])) {
        l = !1;
        break e;
      }
      l = !0;
    }
    a = !l;
  }
  if (a) return null;
  switch (l = t ? vt(t) : window, e) {
    case "focus":
      (Mu(l) || l.contentEditable === "true") && (_t = l, Al = t, fn = null);
      break;
    case "blur":
      fn = Al = _t = null;
      break;
    case "mousedown":
      Vl = !0;
      break;
    case "contextmenu":
    case "mouseup":
    case "dragend":
      return Vl = !1, ji(n, r);
    case "selectionchange":
      if (cf) break;
    case "keydown":
    case "keyup":
      return ji(n, r);
  }
  return null;
} }, df = ce.extend({ animationName: null, elapsedTime: null, pseudoElement: null }), pf = ce.extend({ clipboardData: function(e) {
  return "clipboardData" in e ? e.clipboardData : window.clipboardData;
} }), mf = In.extend({ relatedTarget: null });
function bn(e) {
  var t = e.keyCode;
  return "charCode" in e ? (e = e.charCode, e === 0 && t === 13 && (e = 13)) : e = t, e === 10 && (e = 13), 32 <= e || e === 13 ? e : 0;
}
var hf = { Esc: "Escape", Spacebar: " ", Left: "ArrowLeft", Up: "ArrowUp", Right: "ArrowRight", Down: "ArrowDown", Del: "Delete", Win: "OS", Menu: "ContextMenu", Apps: "ContextMenu", Scroll: "ScrollLock", MozPrintableKey: "Unidentified" }, vf = {
  8: "Backspace",
  9: "Tab",
  12: "Clear",
  13: "Enter",
  16: "Shift",
  17: "Control",
  18: "Alt",
  19: "Pause",
  20: "CapsLock",
  27: "Escape",
  32: " ",
  33: "PageUp",
  34: "PageDown",
  35: "End",
  36: "Home",
  37: "ArrowLeft",
  38: "ArrowUp",
  39: "ArrowRight",
  40: "ArrowDown",
  45: "Insert",
  46: "Delete",
  112: "F1",
  113: "F2",
  114: "F3",
  115: "F4",
  116: "F5",
  117: "F6",
  118: "F7",
  119: "F8",
  120: "F9",
  121: "F10",
  122: "F11",
  123: "F12",
  144: "NumLock",
  145: "ScrollLock",
  224: "Meta"
}, gf = In.extend({ key: function(e) {
  if (e.key) {
    var t = hf[e.key] || e.key;
    if (t !== "Unidentified") return t;
  }
  return e.type === "keypress" ? (e = bn(e), e === 13 ? "Enter" : String.fromCharCode(e)) : e.type === "keydown" || e.type === "keyup" ? vf[e.keyCode] || "Unidentified" : "";
}, location: null, ctrlKey: null, shiftKey: null, altKey: null, metaKey: null, repeat: null, locale: null, getModifierState: ja, charCode: function(e) {
  return e.type === "keypress" ? bn(e) : 0;
}, keyCode: function(e) {
  return e.type === "keydown" || e.type === "keyup" ? e.keyCode : 0;
}, which: function(e) {
  return e.type === "keypress" ? bn(e) : e.type === "keydown" || e.type === "keyup" ? e.keyCode : 0;
} }), yf = Rn.extend({ dataTransfer: null }), Ef = In.extend({ touches: null, targetTouches: null, changedTouches: null, altKey: null, metaKey: null, ctrlKey: null, shiftKey: null, getModifierState: ja }), Cf = ce.extend({ propertyName: null, elapsedTime: null, pseudoElement: null }), wf = Rn.extend({ deltaX: function(e) {
  return "deltaX" in e ? e.deltaX : "wheelDeltaX" in e ? -e.wheelDeltaX : 0;
}, deltaY: function(e) {
  return "deltaY" in e ? e.deltaY : "wheelDeltaY" in e ? -e.wheelDeltaY : "wheelDelta" in e ? -e.wheelDelta : 0;
}, deltaZ: null, deltaMode: null }), kf = { eventTypes: yu, extractEvents: function(e, t, n, r) {
  var l = Eu.get(e);
  if (!l) return null;
  switch (e) {
    case "keypress":
      if (bn(n) === 0) return null;
    case "keydown":
    case "keyup":
      e = gf;
      break;
    case "blur":
    case "focus":
      e = mf;
      break;
    case "click":
      if (n.button === 2) return null;
    case "auxclick":
    case "dblclick":
    case "mousedown":
    case "mousemove":
    case "mouseup":
    case "mouseout":
    case "mouseover":
    case "contextmenu":
      e = Rn;
      break;
    case "drag":
    case "dragend":
    case "dragenter":
    case "dragexit":
    case "dragleave":
    case "dragover":
    case "dragstart":
    case "drop":
      e = yf;
      break;
    case "touchcancel":
    case "touchend":
    case "touchmove":
    case "touchstart":
      e = Ef;
      break;
    case au:
    case iu:
    case ou:
      e = df;
      break;
    case uu:
      e = Cf;
      break;
    case "scroll":
      e = In;
      break;
    case "wheel":
      e = wf;
      break;
    case "copy":
    case "cut":
    case "paste":
      e = pf;
      break;
    case "gotpointercapture":
    case "lostpointercapture":
    case "pointercancel":
    case "pointerdown":
    case "pointermove":
    case "pointerout":
    case "pointerover":
    case "pointerup":
      e = Lu;
      break;
    default:
      e = ce;
  }
  return t = e.getPooled(l, t, n, r), Vt(t), t;
} };
if (dr) throw Error(h(101));
dr = Array.prototype.slice.call("ResponderEventPlugin SimpleEventPlugin EnterLeaveEventPlugin ChangeEventPlugin SelectEventPlugin BeforeInputEventPlugin".split(" "));
Ao();
var xf = On;
pa = Fa;
jo = xf;
Uo = vt;
Vo({ SimpleEventPlugin: kf, EnterLeaveEventPlugin: of, ChangeEventPlugin: rf, SelectEventPlugin: ff, BeforeInputEventPlugin: Gc });
var Hl = [], Ot = -1;
function F(e) {
  0 > Ot || (e.current = Hl[Ot], Hl[Ot] = null, Ot--);
}
function U(e, t) {
  Ot++, Hl[Ot] = e.current, e.current = t;
}
var qe = {}, G = { current: qe }, ee = { current: !1 }, yt = qe;
function Ht(e, t) {
  var n = e.type.contextTypes;
  if (!n) return qe;
  var r = e.stateNode;
  if (r && r.__reactInternalMemoizedUnmaskedChildContext === t) return r.__reactInternalMemoizedMaskedChildContext;
  var l = {}, a;
  for (a in n) l[a] = t[a];
  return r && (e = e.stateNode, e.__reactInternalMemoizedUnmaskedChildContext = t, e.__reactInternalMemoizedMaskedChildContext = l), l;
}
function te(e) {
  return e = e.childContextTypes, e != null;
}
function yr() {
  F(ee), F(G);
}
function Ui(e, t, n) {
  if (G.current !== qe) throw Error(h(168));
  U(G, t), U(ee, n);
}
function Uu(e, t, n) {
  var r = e.stateNode;
  if (e = t.childContextTypes, typeof r.getChildContext != "function") return n;
  r = r.getChildContext();
  for (var l in r) if (!(l in e)) throw Error(h(108, Fe(t) || "Unknown", l));
  return Z({}, n, {}, r);
}
function er(e) {
  return e = (e = e.stateNode) && e.__reactInternalMemoizedMergedChildContext || qe, yt = G.current, U(G, e), U(ee, ee.current), !0;
}
function Ai(e, t, n) {
  var r = e.stateNode;
  if (!r) throw Error(h(169));
  n ? (e = Uu(e, t, yt), r.__reactInternalMemoizedMergedChildContext = e, F(ee), F(G), U(G, e)) : F(ee), U(ee, n);
}
var Sf = W.unstable_runWithPriority, Ua = W.unstable_scheduleCallback, Au = W.unstable_cancelCallback, Vi = W.unstable_requestPaint, Bl = W.unstable_now, Tf = W.unstable_getCurrentPriorityLevel, Hr = W.unstable_ImmediatePriority, Vu = W.unstable_UserBlockingPriority, Hu = W.unstable_NormalPriority, Bu = W.unstable_LowPriority, $u = W.unstable_IdlePriority, Wu = {}, Nf = W.unstable_shouldYield, Pf = Vi !== void 0 ? Vi : function() {
}, Ie = null, tr = null, il = !1, Hi = Bl(), fe = 1e4 > Hi ? Bl : function() {
  return Bl() - Hi;
};
function Br() {
  switch (Tf()) {
    case Hr:
      return 99;
    case Vu:
      return 98;
    case Hu:
      return 97;
    case Bu:
      return 96;
    case $u:
      return 95;
    default:
      throw Error(h(332));
  }
}
function Qu(e) {
  switch (e) {
    case 99:
      return Hr;
    case 98:
      return Vu;
    case 97:
      return Hu;
    case 96:
      return Bu;
    case 95:
      return $u;
    default:
      throw Error(h(332));
  }
}
function be(e, t) {
  return e = Qu(e), Sf(e, t);
}
function Ku(e, t, n) {
  return e = Qu(e), Ua(e, t, n);
}
function Bi(e) {
  return Ie === null ? (Ie = [e], tr = Ua(Hr, Yu)) : Ie.push(e), Wu;
}
function Ne() {
  if (tr !== null) {
    var e = tr;
    tr = null, Au(e);
  }
  Yu();
}
function Yu() {
  if (!il && Ie !== null) {
    il = !0;
    var e = 0;
    try {
      var t = Ie;
      be(99, function() {
        for (; e < t.length; e++) {
          var n = t[e];
          do
            n = n(!0);
          while (n !== null);
        }
      }), Ie = null;
    } catch (n) {
      throw Ie !== null && (Ie = Ie.slice(e + 1)), Ua(Hr, Ne), n;
    } finally {
      il = !1;
    }
  }
}
function nr(e, t, n) {
  return n /= 10, 1073741821 - (((1073741821 - e + t / 10) / n | 0) + 1) * n;
}
function he(e, t) {
  if (e && e.defaultProps) {
    t = Z({}, t), e = e.defaultProps;
    for (var n in e) t[n] === void 0 && (t[n] = e[n]);
  }
  return t;
}
var Er = { current: null }, Cr = null, It = null, wr = null;
function Aa() {
  wr = It = Cr = null;
}
function Va(e) {
  var t = Er.current;
  F(Er), e.type._context._currentValue = t;
}
function Xu(e, t) {
  for (; e !== null; ) {
    var n = e.alternate;
    if (e.childExpirationTime < t) e.childExpirationTime = t, n !== null && n.childExpirationTime < t && (n.childExpirationTime = t);
    else if (n !== null && n.childExpirationTime < t) n.childExpirationTime = t;
    else break;
    e = e.return;
  }
}
function zt(e, t) {
  Cr = e, wr = It = null, e = e.dependencies, e !== null && e.firstContext !== null && (e.expirationTime >= t && (we = !0), e.firstContext = null);
}
function pe(e, t) {
  if (wr !== e && t !== !1 && t !== 0)
    if ((typeof t != "number" || t === 1073741823) && (wr = e, t = 1073741823), t = { context: e, observedBits: t, next: null }, It === null) {
      if (Cr === null) throw Error(h(308));
      It = t, Cr.dependencies = { expirationTime: 0, firstContext: t, responders: null };
    } else It = It.next = t;
  return e._currentValue;
}
var Ue = !1;
function Ha(e) {
  e.updateQueue = { baseState: e.memoizedState, baseQueue: null, shared: { pending: null }, effects: null };
}
function Ba(e, t) {
  e = e.updateQueue, t.updateQueue === e && (t.updateQueue = { baseState: e.baseState, baseQueue: e.baseQueue, shared: e.shared, effects: e.effects });
}
function Ye(e, t) {
  return e = { expirationTime: e, suspenseConfig: t, tag: 0, payload: null, callback: null, next: null }, e.next = e;
}
function Xe(e, t) {
  if (e = e.updateQueue, e !== null) {
    e = e.shared;
    var n = e.pending;
    n === null ? t.next = t : (t.next = n.next, n.next = t), e.pending = t;
  }
}
function $i(e, t) {
  var n = e.alternate;
  n !== null && Ba(n, e), e = e.updateQueue, n = e.baseQueue, n === null ? (e.baseQueue = t.next = t, t.next = t) : (t.next = n.next, n.next = t);
}
function Cn(e, t, n, r) {
  var l = e.updateQueue;
  Ue = !1;
  var a = l.baseQueue, o = l.shared.pending;
  if (o !== null) {
    if (a !== null) {
      var i = a.next;
      a.next = o.next, o.next = i;
    }
    a = o, l.shared.pending = null, i = e.alternate, i !== null && (i = i.updateQueue, i !== null && (i.baseQueue = o));
  }
  if (a !== null) {
    i = a.next;
    var s = l.baseState, d = 0, v = null, E = null, P = null;
    if (i !== null) {
      var R = i;
      do {
        if (o = R.expirationTime, o < r) {
          var b = { expirationTime: R.expirationTime, suspenseConfig: R.suspenseConfig, tag: R.tag, payload: R.payload, callback: R.callback, next: null };
          P === null ? (E = P = b, v = s) : P = P.next = b, o > d && (d = o);
        } else {
          P !== null && (P = P.next = { expirationTime: 1073741823, suspenseConfig: R.suspenseConfig, tag: R.tag, payload: R.payload, callback: R.callback, next: null }), Ss(o, R.suspenseConfig);
          e: {
            var A = e, f = R;
            switch (o = t, b = n, f.tag) {
              case 1:
                if (A = f.payload, typeof A == "function") {
                  s = A.call(b, s, o);
                  break e;
                }
                s = A;
                break e;
              case 3:
                A.effectTag = A.effectTag & -4097 | 64;
              case 0:
                if (A = f.payload, o = typeof A == "function" ? A.call(b, s, o) : A, o == null) break e;
                s = Z({}, s, o);
                break e;
              case 2:
                Ue = !0;
            }
          }
          R.callback !== null && (e.effectTag |= 32, o = l.effects, o === null ? l.effects = [R] : o.push(R));
        }
        if (R = R.next, R === null || R === i) {
          if (o = l.shared.pending, o === null) break;
          R = a.next = o.next, o.next = i, l.baseQueue = a = o, l.shared.pending = null;
        }
      } while (!0);
    }
    P === null ? v = s : P.next = E, l.baseState = v, l.baseQueue = P, Yr(d), e.expirationTime = d, e.memoizedState = s;
  }
}
function Wi(e, t, n) {
  if (e = t.effects, t.effects = null, e !== null) for (t = 0; t < e.length; t++) {
    var r = e[t], l = r.callback;
    if (l !== null) {
      if (r.callback = null, r = l, l = n, typeof r != "function") throw Error(h(191, r));
      r.call(l);
    }
  }
}
var dn = ve.ReactCurrentBatchConfig, Gu = new Lr.Component().refs;
function kr(e, t, n, r) {
  t = e.memoizedState, n = n(r, t), n = n == null ? t : Z({}, t, n), e.memoizedState = n, e.expirationTime === 0 && (e.updateQueue.baseState = n);
}
var $r = { isMounted: function(e) {
  return (e = e._reactInternalFiber) ? Ct(e) === e : !1;
}, enqueueSetState: function(e, t, n) {
  e = e._reactInternalFiber;
  var r = Se(), l = dn.suspense;
  r = mt(r, e, l), l = Ye(r, l), l.payload = t, n != null && (l.callback = n), Xe(e, l), Je(e, r);
}, enqueueReplaceState: function(e, t, n) {
  e = e._reactInternalFiber;
  var r = Se(), l = dn.suspense;
  r = mt(r, e, l), l = Ye(r, l), l.tag = 1, l.payload = t, n != null && (l.callback = n), Xe(e, l), Je(e, r);
}, enqueueForceUpdate: function(e, t) {
  e = e._reactInternalFiber;
  var n = Se(), r = dn.suspense;
  n = mt(n, e, r), r = Ye(n, r), r.tag = 2, t != null && (r.callback = t), Xe(e, r), Je(e, n);
} };
function Qi(e, t, n, r, l, a, o) {
  return e = e.stateNode, typeof e.shouldComponentUpdate == "function" ? e.shouldComponentUpdate(r, a, o) : t.prototype && t.prototype.isPureReactComponent ? !En(n, r) || !En(l, a) : !0;
}
function Ju(e, t, n) {
  var r = !1, l = qe, a = t.contextType;
  return typeof a == "object" && a !== null ? a = pe(a) : (l = te(t) ? yt : G.current, r = t.contextTypes, a = (r = r != null) ? Ht(e, l) : qe), t = new t(n, a), e.memoizedState = t.state !== null && t.state !== void 0 ? t.state : null, t.updater = $r, e.stateNode = t, t._reactInternalFiber = e, r && (e = e.stateNode, e.__reactInternalMemoizedUnmaskedChildContext = l, e.__reactInternalMemoizedMaskedChildContext = a), t;
}
function Ki(e, t, n, r) {
  e = t.state, typeof t.componentWillReceiveProps == "function" && t.componentWillReceiveProps(n, r), typeof t.UNSAFE_componentWillReceiveProps == "function" && t.UNSAFE_componentWillReceiveProps(n, r), t.state !== e && $r.enqueueReplaceState(t, t.state, null);
}
function $l(e, t, n, r) {
  var l = e.stateNode;
  l.props = n, l.state = e.memoizedState, l.refs = Gu, Ha(e);
  var a = t.contextType;
  typeof a == "object" && a !== null ? l.context = pe(a) : (a = te(t) ? yt : G.current, l.context = Ht(e, a)), Cn(e, n, l, r), l.state = e.memoizedState, a = t.getDerivedStateFromProps, typeof a == "function" && (kr(e, t, a, n), l.state = e.memoizedState), typeof t.getDerivedStateFromProps == "function" || typeof l.getSnapshotBeforeUpdate == "function" || typeof l.UNSAFE_componentWillMount != "function" && typeof l.componentWillMount != "function" || (t = l.state, typeof l.componentWillMount == "function" && l.componentWillMount(), typeof l.UNSAFE_componentWillMount == "function" && l.UNSAFE_componentWillMount(), t !== l.state && $r.enqueueReplaceState(l, l.state, null), Cn(e, n, l, r), l.state = e.memoizedState), typeof l.componentDidMount == "function" && (e.effectTag |= 4);
}
var Vn = Array.isArray;
function tn(e, t, n) {
  if (e = n.ref, e !== null && typeof e != "function" && typeof e != "object") {
    if (n._owner) {
      if (n = n._owner, n) {
        if (n.tag !== 1) throw Error(h(309));
        var r = n.stateNode;
      }
      if (!r) throw Error(h(147, e));
      var l = "" + e;
      return t !== null && t.ref !== null && typeof t.ref == "function" && t.ref._stringRef === l ? t.ref : (t = function(a) {
        var o = r.refs;
        o === Gu && (o = r.refs = {}), a === null ? delete o[l] : o[l] = a;
      }, t._stringRef = l, t);
    }
    if (typeof e != "string") throw Error(h(284));
    if (!n._owner) throw Error(h(290, e));
  }
  return e;
}
function Hn(e, t) {
  if (e.type !== "textarea") throw Error(h(31, Object.prototype.toString.call(t) === "[object Object]" ? "object with keys {" + Object.keys(t).join(", ") + "}" : t, ""));
}
function Zu(e) {
  function t(f, c) {
    if (e) {
      var p = f.lastEffect;
      p !== null ? (p.nextEffect = c, f.lastEffect = c) : f.firstEffect = f.lastEffect = c, c.nextEffect = null, c.effectTag = 8;
    }
  }
  function n(f, c) {
    if (!e) return null;
    for (; c !== null; ) t(f, c), c = c.sibling;
    return null;
  }
  function r(f, c) {
    for (f = /* @__PURE__ */ new Map(); c !== null; ) c.key !== null ? f.set(c.key, c) : f.set(c.index, c), c = c.sibling;
    return f;
  }
  function l(f, c) {
    return f = Et(f, c), f.index = 0, f.sibling = null, f;
  }
  function a(f, c, p) {
    return f.index = p, e ? (p = f.alternate, p !== null ? (p = p.index, p < c ? (f.effectTag = 2, c) : p) : (f.effectTag = 2, c)) : c;
  }
  function o(f) {
    return e && f.alternate === null && (f.effectTag = 2), f;
  }
  function i(f, c, p, m) {
    return c === null || c.tag !== 6 ? (c = dl(p, f.mode, m), c.return = f, c) : (c = l(c, p), c.return = f, c);
  }
  function s(f, c, p, m) {
    return c !== null && c.elementType === p.type ? (m = l(c, p.props), m.ref = tn(f, c, p), m.return = f, m) : (m = ir(p.type, p.key, p.props, null, f.mode, m), m.ref = tn(f, c, p), m.return = f, m);
  }
  function d(f, c, p, m) {
    return c === null || c.tag !== 4 || c.stateNode.containerInfo !== p.containerInfo || c.stateNode.implementation !== p.implementation ? (c = pl(p, f.mode, m), c.return = f, c) : (c = l(c, p.children || []), c.return = f, c);
  }
  function v(f, c, p, m, g) {
    return c === null || c.tag !== 7 ? (c = $e(p, f.mode, m, g), c.return = f, c) : (c = l(c, p), c.return = f, c);
  }
  function E(f, c, p) {
    if (typeof c == "string" || typeof c == "number") return c = dl("" + c, f.mode, p), c.return = f, c;
    if (typeof c == "object" && c !== null) {
      switch (c.$$typeof) {
        case Ln:
          return p = ir(c.type, c.key, c.props, null, f.mode, p), p.ref = tn(f, null, c), p.return = f, p;
        case Tt:
          return c = pl(c, f.mode, p), c.return = f, c;
      }
      if (Vn(c) || Gt(c)) return c = $e(c, f.mode, p, null), c.return = f, c;
      Hn(f, c);
    }
    return null;
  }
  function P(f, c, p, m) {
    var g = c !== null ? c.key : null;
    if (typeof p == "string" || typeof p == "number") return g !== null ? null : i(f, c, "" + p, m);
    if (typeof p == "object" && p !== null) {
      switch (p.$$typeof) {
        case Ln:
          return p.key === g ? p.type === at ? v(f, c, p.props.children, m, g) : s(f, c, p, m) : null;
        case Tt:
          return p.key === g ? d(f, c, p, m) : null;
      }
      if (Vn(p) || Gt(p)) return g !== null ? null : v(f, c, p, m, null);
      Hn(f, p);
    }
    return null;
  }
  function R(f, c, p, m, g) {
    if (typeof m == "string" || typeof m == "number") return f = f.get(p) || null, i(c, f, "" + m, g);
    if (typeof m == "object" && m !== null) {
      switch (m.$$typeof) {
        case Ln:
          return f = f.get(m.key === null ? p : m.key) || null, m.type === at ? v(c, f, m.props.children, g, m.key) : s(c, f, m, g);
        case Tt:
          return f = f.get(m.key === null ? p : m.key) || null, d(c, f, m, g);
      }
      if (Vn(m) || Gt(m)) return f = f.get(p) || null, v(c, f, m, g, null);
      Hn(c, m);
    }
    return null;
  }
  function b(f, c, p, m) {
    for (var g = null, C = null, k = c, _ = c = 0, O = null; k !== null && _ < p.length; _++) {
      k.index > _ ? (O = k, k = null) : O = k.sibling;
      var T = P(f, k, p[_], m);
      if (T === null) {
        k === null && (k = O);
        break;
      }
      e && k && T.alternate === null && t(f, k), c = a(T, c, _), C === null ? g = T : C.sibling = T, C = T, k = O;
    }
    if (_ === p.length) return n(f, k), g;
    if (k === null) {
      for (; _ < p.length; _++) k = E(f, p[_], m), k !== null && (c = a(k, c, _), C === null ? g = k : C.sibling = k, C = k);
      return g;
    }
    for (k = r(f, k); _ < p.length; _++) O = R(k, f, _, p[_], m), O !== null && (e && O.alternate !== null && k.delete(O.key === null ? _ : O.key), c = a(O, c, _), C === null ? g = O : C.sibling = O, C = O);
    return e && k.forEach(function(le) {
      return t(f, le);
    }), g;
  }
  function A(f, c, p, m) {
    var g = Gt(p);
    if (typeof g != "function") throw Error(h(150));
    if (p = g.call(p), p == null) throw Error(h(151));
    for (var C = g = null, k = c, _ = c = 0, O = null, T = p.next(); k !== null && !T.done; _++, T = p.next()) {
      k.index > _ ? (O = k, k = null) : O = k.sibling;
      var le = P(f, k, T.value, m);
      if (le === null) {
        k === null && (k = O);
        break;
      }
      e && k && le.alternate === null && t(f, k), c = a(le, c, _), C === null ? g = le : C.sibling = le, C = le, k = O;
    }
    if (T.done) return n(f, k), g;
    if (k === null) {
      for (; !T.done; _++, T = p.next()) T = E(f, T.value, m), T !== null && (c = a(T, c, _), C === null ? g = T : C.sibling = T, C = T);
      return g;
    }
    for (k = r(f, k); !T.done; _++, T = p.next()) T = R(k, f, _, T.value, m), T !== null && (e && T.alternate !== null && k.delete(T.key === null ? _ : T.key), c = a(T, c, _), C === null ? g = T : C.sibling = T, C = T);
    return e && k.forEach(function(ae) {
      return t(f, ae);
    }), g;
  }
  return function(f, c, p, m) {
    var g = typeof p == "object" && p !== null && p.type === at && p.key === null;
    g && (p = p.props.children);
    var C = typeof p == "object" && p !== null;
    if (C) switch (p.$$typeof) {
      case Ln:
        e: {
          for (C = p.key, g = c; g !== null; ) {
            if (g.key === C) {
              switch (g.tag) {
                case 7:
                  if (p.type === at) {
                    n(f, g.sibling), c = l(g, p.props.children), c.return = f, f = c;
                    break e;
                  }
                  break;
                default:
                  if (g.elementType === p.type) {
                    n(
                      f,
                      g.sibling
                    ), c = l(g, p.props), c.ref = tn(f, g, p), c.return = f, f = c;
                    break e;
                  }
              }
              n(f, g);
              break;
            } else t(f, g);
            g = g.sibling;
          }
          p.type === at ? (c = $e(p.props.children, f.mode, m, p.key), c.return = f, f = c) : (m = ir(p.type, p.key, p.props, null, f.mode, m), m.ref = tn(f, c, p), m.return = f, f = m);
        }
        return o(f);
      case Tt:
        e: {
          for (g = p.key; c !== null; ) {
            if (c.key === g) if (c.tag === 4 && c.stateNode.containerInfo === p.containerInfo && c.stateNode.implementation === p.implementation) {
              n(f, c.sibling), c = l(c, p.children || []), c.return = f, f = c;
              break e;
            } else {
              n(f, c);
              break;
            }
            else t(f, c);
            c = c.sibling;
          }
          c = pl(p, f.mode, m), c.return = f, f = c;
        }
        return o(f);
    }
    if (typeof p == "string" || typeof p == "number") return p = "" + p, c !== null && c.tag === 6 ? (n(f, c.sibling), c = l(c, p), c.return = f, f = c) : (n(f, c), c = dl(p, f.mode, m), c.return = f, f = c), o(f);
    if (Vn(p)) return b(f, c, p, m);
    if (Gt(p)) return A(f, c, p, m);
    if (C && Hn(f, p), typeof p > "u" && !g) switch (f.tag) {
      case 1:
      case 0:
        throw f = f.type, Error(h(152, f.displayName || f.name || "Component"));
    }
    return n(f, c);
  };
}
var Bt = Zu(!0), $a = Zu(!1), Mn = {}, xe = { current: Mn }, wn = { current: Mn }, kn = { current: Mn };
function ot(e) {
  if (e === Mn) throw Error(h(174));
  return e;
}
function Wl(e, t) {
  switch (U(kn, t), U(wn, e), U(xe, Mn), e = t.nodeType, e) {
    case 9:
    case 11:
      t = (t = t.documentElement) ? t.namespaceURI : Pl(null, "");
      break;
    default:
      e = e === 8 ? t.parentNode : t, t = e.namespaceURI || null, e = e.tagName, t = Pl(t, e);
  }
  F(xe), U(xe, t);
}
function $t() {
  F(xe), F(wn), F(kn);
}
function Yi(e) {
  ot(kn.current);
  var t = ot(xe.current), n = Pl(t, e.type);
  t !== n && (U(wn, e), U(xe, n));
}
function Wa(e) {
  wn.current === e && (F(xe), F(wn));
}
var L = { current: 0 };
function xr(e) {
  for (var t = e; t !== null; ) {
    if (t.tag === 13) {
      var n = t.memoizedState;
      if (n !== null && (n = n.dehydrated, n === null || n.data === Ra || n.data === Ma)) return t;
    } else if (t.tag === 19 && t.memoizedProps.revealOrder !== void 0) {
      if (t.effectTag & 64) return t;
    } else if (t.child !== null) {
      t.child.return = t, t = t.child;
      continue;
    }
    if (t === e) break;
    for (; t.sibling === null; ) {
      if (t.return === null || t.return === e) return null;
      t = t.return;
    }
    t.sibling.return = t.return, t = t.sibling;
  }
  return null;
}
function Qa(e, t) {
  return { responder: e, props: t };
}
var rr = ve.ReactCurrentDispatcher, de = ve.ReactCurrentBatchConfig, He = 0, H = null, Y = null, X = null, Sr = !1;
function ie() {
  throw Error(h(321));
}
function Ka(e, t) {
  if (t === null) return !1;
  for (var n = 0; n < t.length && n < e.length; n++) if (!gt(e[n], t[n])) return !1;
  return !0;
}
function Ya(e, t, n, r, l, a) {
  if (He = a, H = t, t.memoizedState = null, t.updateQueue = null, t.expirationTime = 0, rr.current = e === null || e.memoizedState === null ? _f : Of, e = n(r, l), t.expirationTime === He) {
    a = 0;
    do {
      if (t.expirationTime = 0, !(25 > a)) throw Error(h(301));
      a += 1, X = Y = null, t.updateQueue = null, rr.current = If, e = n(r, l);
    } while (t.expirationTime === He);
  }
  if (rr.current = Pr, t = Y !== null && Y.next !== null, He = 0, X = Y = H = null, Sr = !1, t) throw Error(h(300));
  return e;
}
function Lt() {
  var e = { memoizedState: null, baseState: null, baseQueue: null, queue: null, next: null };
  return X === null ? H.memoizedState = X = e : X = X.next = e, X;
}
function Qt() {
  if (Y === null) {
    var e = H.alternate;
    e = e !== null ? e.memoizedState : null;
  } else e = Y.next;
  var t = X === null ? H.memoizedState : X.next;
  if (t !== null) X = t, Y = e;
  else {
    if (e === null) throw Error(h(310));
    Y = e, e = { memoizedState: Y.memoizedState, baseState: Y.baseState, baseQueue: Y.baseQueue, queue: Y.queue, next: null }, X === null ? H.memoizedState = X = e : X = X.next = e;
  }
  return X;
}
function ft(e, t) {
  return typeof t == "function" ? t(e) : t;
}
function Bn(e) {
  var t = Qt(), n = t.queue;
  if (n === null) throw Error(h(311));
  n.lastRenderedReducer = e;
  var r = Y, l = r.baseQueue, a = n.pending;
  if (a !== null) {
    if (l !== null) {
      var o = l.next;
      l.next = a.next, a.next = o;
    }
    r.baseQueue = l = a, n.pending = null;
  }
  if (l !== null) {
    l = l.next, r = r.baseState;
    var i = o = a = null, s = l;
    do {
      var d = s.expirationTime;
      if (d < He) {
        var v = { expirationTime: s.expirationTime, suspenseConfig: s.suspenseConfig, action: s.action, eagerReducer: s.eagerReducer, eagerState: s.eagerState, next: null };
        i === null ? (o = i = v, a = r) : i = i.next = v, d > H.expirationTime && (H.expirationTime = d, Yr(d));
      } else i !== null && (i = i.next = { expirationTime: 1073741823, suspenseConfig: s.suspenseConfig, action: s.action, eagerReducer: s.eagerReducer, eagerState: s.eagerState, next: null }), Ss(d, s.suspenseConfig), r = s.eagerReducer === e ? s.eagerState : e(r, s.action);
      s = s.next;
    } while (s !== null && s !== l);
    i === null ? a = r : i.next = o, gt(r, t.memoizedState) || (we = !0), t.memoizedState = r, t.baseState = a, t.baseQueue = i, n.lastRenderedState = r;
  }
  return [t.memoizedState, n.dispatch];
}
function $n(e) {
  var t = Qt(), n = t.queue;
  if (n === null) throw Error(h(311));
  n.lastRenderedReducer = e;
  var r = n.dispatch, l = n.pending, a = t.memoizedState;
  if (l !== null) {
    n.pending = null;
    var o = l = l.next;
    do
      a = e(a, o.action), o = o.next;
    while (o !== l);
    gt(a, t.memoizedState) || (we = !0), t.memoizedState = a, t.baseQueue === null && (t.baseState = a), n.lastRenderedState = a;
  }
  return [a, r];
}
function ol(e) {
  var t = Lt();
  return typeof e == "function" && (e = e()), t.memoizedState = t.baseState = e, e = t.queue = { pending: null, dispatch: null, lastRenderedReducer: ft, lastRenderedState: e }, e = e.dispatch = rs.bind(null, H, e), [t.memoizedState, e];
}
function Ql(e, t, n, r) {
  return e = { tag: e, create: t, destroy: n, deps: r, next: null }, t = H.updateQueue, t === null ? (t = { lastEffect: null }, H.updateQueue = t, t.lastEffect = e.next = e) : (n = t.lastEffect, n === null ? t.lastEffect = e.next = e : (r = n.next, n.next = e, e.next = r, t.lastEffect = e)), e;
}
function qu() {
  return Qt().memoizedState;
}
function Kl(e, t, n, r) {
  var l = Lt();
  H.effectTag |= e, l.memoizedState = Ql(1 | t, n, void 0, r === void 0 ? null : r);
}
function Xa(e, t, n, r) {
  var l = Qt();
  r = r === void 0 ? null : r;
  var a = void 0;
  if (Y !== null) {
    var o = Y.memoizedState;
    if (a = o.destroy, r !== null && Ka(r, o.deps)) {
      Ql(t, n, a, r);
      return;
    }
  }
  H.effectTag |= e, l.memoizedState = Ql(1 | t, n, a, r);
}
function Xi(e, t) {
  return Kl(516, 4, e, t);
}
function Tr(e, t) {
  return Xa(516, 4, e, t);
}
function bu(e, t) {
  return Xa(4, 2, e, t);
}
function es(e, t) {
  if (typeof t == "function") return e = e(), t(e), function() {
    t(null);
  };
  if (t != null) return e = e(), t.current = e, function() {
    t.current = null;
  };
}
function ts(e, t, n) {
  return n = n != null ? n.concat([e]) : null, Xa(4, 2, es.bind(null, t, e), n);
}
function Ga() {
}
function Gi(e, t) {
  return Lt().memoizedState = [e, t === void 0 ? null : t], e;
}
function Nr(e, t) {
  var n = Qt();
  t = t === void 0 ? null : t;
  var r = n.memoizedState;
  return r !== null && t !== null && Ka(t, r[1]) ? r[0] : (n.memoizedState = [e, t], e);
}
function ns(e, t) {
  var n = Qt();
  t = t === void 0 ? null : t;
  var r = n.memoizedState;
  return r !== null && t !== null && Ka(t, r[1]) ? r[0] : (e = e(), n.memoizedState = [e, t], e);
}
function Ja(e, t, n) {
  var r = Br();
  be(98 > r ? 98 : r, function() {
    e(!0);
  }), be(97 < r ? 97 : r, function() {
    var l = de.suspense;
    de.suspense = t === void 0 ? null : t;
    try {
      e(!1), n();
    } finally {
      de.suspense = l;
    }
  });
}
function rs(e, t, n) {
  var r = Se(), l = dn.suspense;
  r = mt(r, e, l), l = { expirationTime: r, suspenseConfig: l, action: n, eagerReducer: null, eagerState: null, next: null };
  var a = t.pending;
  if (a === null ? l.next = l : (l.next = a.next, a.next = l), t.pending = l, a = e.alternate, e === H || a !== null && a === H) Sr = !0, l.expirationTime = He, H.expirationTime = He;
  else {
    if (e.expirationTime === 0 && (a === null || a.expirationTime === 0) && (a = t.lastRenderedReducer, a !== null)) try {
      var o = t.lastRenderedState, i = a(o, n);
      if (l.eagerReducer = a, l.eagerState = i, gt(i, o)) return;
    } catch {
    } finally {
    }
    Je(
      e,
      r
    );
  }
}
var Pr = { readContext: pe, useCallback: ie, useContext: ie, useEffect: ie, useImperativeHandle: ie, useLayoutEffect: ie, useMemo: ie, useReducer: ie, useRef: ie, useState: ie, useDebugValue: ie, useResponder: ie, useDeferredValue: ie, useTransition: ie }, _f = { readContext: pe, useCallback: Gi, useContext: pe, useEffect: Xi, useImperativeHandle: function(e, t, n) {
  return n = n != null ? n.concat([e]) : null, Kl(4, 2, es.bind(null, t, e), n);
}, useLayoutEffect: function(e, t) {
  return Kl(4, 2, e, t);
}, useMemo: function(e, t) {
  var n = Lt();
  return t = t === void 0 ? null : t, e = e(), n.memoizedState = [
    e,
    t
  ], e;
}, useReducer: function(e, t, n) {
  var r = Lt();
  return t = n !== void 0 ? n(t) : t, r.memoizedState = r.baseState = t, e = r.queue = { pending: null, dispatch: null, lastRenderedReducer: e, lastRenderedState: t }, e = e.dispatch = rs.bind(null, H, e), [r.memoizedState, e];
}, useRef: function(e) {
  var t = Lt();
  return e = { current: e }, t.memoizedState = e;
}, useState: ol, useDebugValue: Ga, useResponder: Qa, useDeferredValue: function(e, t) {
  var n = ol(e), r = n[0], l = n[1];
  return Xi(function() {
    var a = de.suspense;
    de.suspense = t === void 0 ? null : t;
    try {
      l(e);
    } finally {
      de.suspense = a;
    }
  }, [e, t]), r;
}, useTransition: function(e) {
  var t = ol(!1), n = t[0];
  return t = t[1], [Gi(Ja.bind(null, t, e), [t, e]), n];
} }, Of = { readContext: pe, useCallback: Nr, useContext: pe, useEffect: Tr, useImperativeHandle: ts, useLayoutEffect: bu, useMemo: ns, useReducer: Bn, useRef: qu, useState: function() {
  return Bn(ft);
}, useDebugValue: Ga, useResponder: Qa, useDeferredValue: function(e, t) {
  var n = Bn(ft), r = n[0], l = n[1];
  return Tr(function() {
    var a = de.suspense;
    de.suspense = t === void 0 ? null : t;
    try {
      l(e);
    } finally {
      de.suspense = a;
    }
  }, [e, t]), r;
}, useTransition: function(e) {
  var t = Bn(ft), n = t[0];
  return t = t[1], [Nr(Ja.bind(null, t, e), [t, e]), n];
} }, If = { readContext: pe, useCallback: Nr, useContext: pe, useEffect: Tr, useImperativeHandle: ts, useLayoutEffect: bu, useMemo: ns, useReducer: $n, useRef: qu, useState: function() {
  return $n(ft);
}, useDebugValue: Ga, useResponder: Qa, useDeferredValue: function(e, t) {
  var n = $n(ft), r = n[0], l = n[1];
  return Tr(function() {
    var a = de.suspense;
    de.suspense = t === void 0 ? null : t;
    try {
      l(e);
    } finally {
      de.suspense = a;
    }
  }, [e, t]), r;
}, useTransition: function(e) {
  var t = $n(ft), n = t[0];
  return t = t[1], [Nr(Ja.bind(
    null,
    t,
    e
  ), [t, e]), n];
} }, Me = null, Be = null, dt = !1;
function ls(e, t) {
  var n = ke(5, null, null, 0);
  n.elementType = "DELETED", n.type = "DELETED", n.stateNode = t, n.return = e, n.effectTag = 8, e.lastEffect !== null ? (e.lastEffect.nextEffect = n, e.lastEffect = n) : e.firstEffect = e.lastEffect = n;
}
function Ji(e, t) {
  switch (e.tag) {
    case 5:
      var n = e.type;
      return t = t.nodeType !== 1 || n.toLowerCase() !== t.nodeName.toLowerCase() ? null : t, t !== null ? (e.stateNode = t, !0) : !1;
    case 6:
      return t = e.pendingProps === "" || t.nodeType !== 3 ? null : t, t !== null ? (e.stateNode = t, !0) : !1;
    case 13:
      return !1;
    default:
      return !1;
  }
}
function Yl(e) {
  if (dt) {
    var t = Be;
    if (t) {
      var n = t;
      if (!Ji(e, t)) {
        if (t = Ft(n.nextSibling), !t || !Ji(e, t)) {
          e.effectTag = e.effectTag & -1025 | 2, dt = !1, Me = e;
          return;
        }
        ls(Me, n);
      }
      Me = e, Be = Ft(t.firstChild);
    } else e.effectTag = e.effectTag & -1025 | 2, dt = !1, Me = e;
  }
}
function Zi(e) {
  for (e = e.return; e !== null && e.tag !== 5 && e.tag !== 3 && e.tag !== 13; ) e = e.return;
  Me = e;
}
function Wn(e) {
  if (e !== Me) return !1;
  if (!dt) return Zi(e), dt = !0, !1;
  var t = e.type;
  if (e.tag !== 5 || t !== "head" && t !== "body" && !Ll(t, e.memoizedProps)) for (t = Be; t; ) ls(e, t), t = Ft(t.nextSibling);
  if (Zi(e), e.tag === 13) {
    if (e = e.memoizedState, e = e !== null ? e.dehydrated : null, !e) throw Error(h(317));
    e: {
      for (e = e.nextSibling, t = 0; e; ) {
        if (e.nodeType === 8) {
          var n = e.data;
          if (n === Su) {
            if (t === 0) {
              Be = Ft(e.nextSibling);
              break e;
            }
            t--;
          } else n !== xu && n !== Ma && n !== Ra || t++;
        }
        e = e.nextSibling;
      }
      Be = null;
    }
  } else Be = Me ? Ft(e.stateNode.nextSibling) : null;
  return !0;
}
function ul() {
  Be = Me = null, dt = !1;
}
var Rf = ve.ReactCurrentOwner, we = !1;
function oe(e, t, n, r) {
  t.child = e === null ? $a(t, null, n, r) : Bt(t, e.child, n, r);
}
function qi(e, t, n, r, l) {
  n = n.render;
  var a = t.ref;
  return zt(t, l), r = Ya(e, t, n, r, a, l), e !== null && !we ? (t.updateQueue = e.updateQueue, t.effectTag &= -517, e.expirationTime <= l && (e.expirationTime = 0), De(e, t, l)) : (t.effectTag |= 1, oe(e, t, r, l), t.child);
}
function bi(e, t, n, r, l, a) {
  if (e === null) {
    var o = n.type;
    return typeof o == "function" && !ti(o) && o.defaultProps === void 0 && n.compare === null && n.defaultProps === void 0 ? (t.tag = 15, t.type = o, as(e, t, o, r, l, a)) : (e = ir(n.type, null, r, null, t.mode, a), e.ref = t.ref, e.return = t, t.child = e);
  }
  return o = e.child, l < a && (l = o.memoizedProps, n = n.compare, n = n !== null ? n : En, n(l, r) && e.ref === t.ref) ? De(e, t, a) : (t.effectTag |= 1, e = Et(o, r), e.ref = t.ref, e.return = t, t.child = e);
}
function as(e, t, n, r, l, a) {
  return e !== null && En(e.memoizedProps, r) && e.ref === t.ref && (we = !1, l < a) ? (t.expirationTime = e.expirationTime, De(e, t, a)) : Xl(e, t, n, r, a);
}
function is(e, t) {
  var n = t.ref;
  (e === null && n !== null || e !== null && e.ref !== n) && (t.effectTag |= 128);
}
function Xl(e, t, n, r, l) {
  var a = te(n) ? yt : G.current;
  return a = Ht(t, a), zt(t, l), n = Ya(e, t, n, r, a, l), e !== null && !we ? (t.updateQueue = e.updateQueue, t.effectTag &= -517, e.expirationTime <= l && (e.expirationTime = 0), De(e, t, l)) : (t.effectTag |= 1, oe(e, t, n, l), t.child);
}
function eo(e, t, n, r, l) {
  if (te(n)) {
    var a = !0;
    er(t);
  } else a = !1;
  if (zt(t, l), t.stateNode === null) e !== null && (e.alternate = null, t.alternate = null, t.effectTag |= 2), Ju(t, n, r), $l(t, n, r, l), r = !0;
  else if (e === null) {
    var o = t.stateNode, i = t.memoizedProps;
    o.props = i;
    var s = o.context, d = n.contextType;
    typeof d == "object" && d !== null ? d = pe(d) : (d = te(n) ? yt : G.current, d = Ht(t, d));
    var v = n.getDerivedStateFromProps, E = typeof v == "function" || typeof o.getSnapshotBeforeUpdate == "function";
    E || typeof o.UNSAFE_componentWillReceiveProps != "function" && typeof o.componentWillReceiveProps != "function" || (i !== r || s !== d) && Ki(t, o, r, d), Ue = !1;
    var P = t.memoizedState;
    o.state = P, Cn(t, r, o, l), s = t.memoizedState, i !== r || P !== s || ee.current || Ue ? (typeof v == "function" && (kr(t, n, v, r), s = t.memoizedState), (i = Ue || Qi(t, n, i, r, P, s, d)) ? (E || typeof o.UNSAFE_componentWillMount != "function" && typeof o.componentWillMount != "function" || (typeof o.componentWillMount == "function" && o.componentWillMount(), typeof o.UNSAFE_componentWillMount == "function" && o.UNSAFE_componentWillMount()), typeof o.componentDidMount == "function" && (t.effectTag |= 4)) : (typeof o.componentDidMount == "function" && (t.effectTag |= 4), t.memoizedProps = r, t.memoizedState = s), o.props = r, o.state = s, o.context = d, r = i) : (typeof o.componentDidMount == "function" && (t.effectTag |= 4), r = !1);
  } else o = t.stateNode, Ba(e, t), i = t.memoizedProps, o.props = t.type === t.elementType ? i : he(t.type, i), s = o.context, d = n.contextType, typeof d == "object" && d !== null ? d = pe(d) : (d = te(n) ? yt : G.current, d = Ht(t, d)), v = n.getDerivedStateFromProps, (E = typeof v == "function" || typeof o.getSnapshotBeforeUpdate == "function") || typeof o.UNSAFE_componentWillReceiveProps != "function" && typeof o.componentWillReceiveProps != "function" || (i !== r || s !== d) && Ki(t, o, r, d), Ue = !1, s = t.memoizedState, o.state = s, Cn(t, r, o, l), P = t.memoizedState, i !== r || s !== P || ee.current || Ue ? (typeof v == "function" && (kr(t, n, v, r), P = t.memoizedState), (v = Ue || Qi(t, n, i, r, s, P, d)) ? (E || typeof o.UNSAFE_componentWillUpdate != "function" && typeof o.componentWillUpdate != "function" || (typeof o.componentWillUpdate == "function" && o.componentWillUpdate(
    r,
    P,
    d
  ), typeof o.UNSAFE_componentWillUpdate == "function" && o.UNSAFE_componentWillUpdate(r, P, d)), typeof o.componentDidUpdate == "function" && (t.effectTag |= 4), typeof o.getSnapshotBeforeUpdate == "function" && (t.effectTag |= 256)) : (typeof o.componentDidUpdate != "function" || i === e.memoizedProps && s === e.memoizedState || (t.effectTag |= 4), typeof o.getSnapshotBeforeUpdate != "function" || i === e.memoizedProps && s === e.memoizedState || (t.effectTag |= 256), t.memoizedProps = r, t.memoizedState = P), o.props = r, o.state = P, o.context = d, r = v) : (typeof o.componentDidUpdate != "function" || i === e.memoizedProps && s === e.memoizedState || (t.effectTag |= 4), typeof o.getSnapshotBeforeUpdate != "function" || i === e.memoizedProps && s === e.memoizedState || (t.effectTag |= 256), r = !1);
  return Gl(e, t, n, r, a, l);
}
function Gl(e, t, n, r, l, a) {
  is(e, t);
  var o = (t.effectTag & 64) !== 0;
  if (!r && !o) return l && Ai(t, n, !1), De(e, t, a);
  r = t.stateNode, Rf.current = t;
  var i = o && typeof n.getDerivedStateFromError != "function" ? null : r.render();
  return t.effectTag |= 1, e !== null && o ? (t.child = Bt(t, e.child, null, a), t.child = Bt(t, null, i, a)) : oe(e, t, i, a), t.memoizedState = r.state, l && Ai(t, n, !0), t.child;
}
function to(e) {
  var t = e.stateNode;
  t.pendingContext ? Ui(e, t.pendingContext, t.pendingContext !== t.context) : t.context && Ui(e, t.context, !1), Wl(e, t.containerInfo);
}
var sl = { dehydrated: null, retryTime: 0 };
function no(e, t, n) {
  var r = t.mode, l = t.pendingProps, a = L.current, o = !1, i;
  if ((i = (t.effectTag & 64) !== 0) || (i = (a & 2) !== 0 && (e === null || e.memoizedState !== null)), i ? (o = !0, t.effectTag &= -65) : e !== null && e.memoizedState === null || l.fallback === void 0 || l.unstable_avoidThisFallback === !0 || (a |= 1), U(L, a & 1), e === null) {
    if (l.fallback !== void 0 && Yl(t), o) {
      if (o = l.fallback, l = $e(null, r, 0, null), l.return = t, !(t.mode & 2)) for (e = t.memoizedState !== null ? t.child.child : t.child, l.child = e; e !== null; ) e.return = l, e = e.sibling;
      return n = $e(o, r, n, null), n.return = t, l.sibling = n, t.memoizedState = sl, t.child = l, n;
    }
    return r = l.children, t.memoizedState = null, t.child = $a(t, null, r, n);
  }
  if (e.memoizedState !== null) {
    if (e = e.child, r = e.sibling, o) {
      if (l = l.fallback, n = Et(e, e.pendingProps), n.return = t, !(t.mode & 2) && (o = t.memoizedState !== null ? t.child.child : t.child, o !== e.child)) for (n.child = o; o !== null; ) o.return = n, o = o.sibling;
      return r = Et(r, l), r.return = t, n.sibling = r, n.childExpirationTime = 0, t.memoizedState = sl, t.child = n, r;
    }
    return n = Bt(t, e.child, l.children, n), t.memoizedState = null, t.child = n;
  }
  if (e = e.child, o) {
    if (o = l.fallback, l = $e(null, r, 0, null), l.return = t, l.child = e, e !== null && (e.return = l), !(t.mode & 2)) for (e = t.memoizedState !== null ? t.child.child : t.child, l.child = e; e !== null; ) e.return = l, e = e.sibling;
    return n = $e(o, r, n, null), n.return = t, l.sibling = n, n.effectTag |= 2, l.childExpirationTime = 0, t.memoizedState = sl, t.child = l, n;
  }
  return t.memoizedState = null, t.child = Bt(t, e, l.children, n);
}
function ro(e, t) {
  e.expirationTime < t && (e.expirationTime = t);
  var n = e.alternate;
  n !== null && n.expirationTime < t && (n.expirationTime = t), Xu(e.return, t);
}
function cl(e, t, n, r, l, a) {
  var o = e.memoizedState;
  o === null ? e.memoizedState = { isBackwards: t, rendering: null, renderingStartTime: 0, last: r, tail: n, tailExpiration: 0, tailMode: l, lastEffect: a } : (o.isBackwards = t, o.rendering = null, o.renderingStartTime = 0, o.last = r, o.tail = n, o.tailExpiration = 0, o.tailMode = l, o.lastEffect = a);
}
function lo(e, t, n) {
  var r = t.pendingProps, l = r.revealOrder, a = r.tail;
  if (oe(e, t, r.children, n), r = L.current, r & 2) r = r & 1 | 2, t.effectTag |= 64;
  else {
    if (e !== null && e.effectTag & 64) e: for (e = t.child; e !== null; ) {
      if (e.tag === 13) e.memoizedState !== null && ro(e, n);
      else if (e.tag === 19) ro(e, n);
      else if (e.child !== null) {
        e.child.return = e, e = e.child;
        continue;
      }
      if (e === t) break e;
      for (; e.sibling === null; ) {
        if (e.return === null || e.return === t) break e;
        e = e.return;
      }
      e.sibling.return = e.return, e = e.sibling;
    }
    r &= 1;
  }
  if (U(L, r), !(t.mode & 2)) t.memoizedState = null;
  else switch (l) {
    case "forwards":
      for (n = t.child, l = null; n !== null; ) e = n.alternate, e !== null && xr(e) === null && (l = n), n = n.sibling;
      n = l, n === null ? (l = t.child, t.child = null) : (l = n.sibling, n.sibling = null), cl(t, !1, l, n, a, t.lastEffect);
      break;
    case "backwards":
      for (n = null, l = t.child, t.child = null; l !== null; ) {
        if (e = l.alternate, e !== null && xr(e) === null) {
          t.child = l;
          break;
        }
        e = l.sibling, l.sibling = n, n = l, l = e;
      }
      cl(t, !0, n, null, a, t.lastEffect);
      break;
    case "together":
      cl(t, !1, null, null, void 0, t.lastEffect);
      break;
    default:
      t.memoizedState = null;
  }
  return t.child;
}
function De(e, t, n) {
  e !== null && (t.dependencies = e.dependencies);
  var r = t.expirationTime;
  if (r !== 0 && Yr(r), t.childExpirationTime < n) return null;
  if (e !== null && t.child !== e.child) throw Error(h(153));
  if (t.child !== null) {
    for (e = t.child, n = Et(e, e.pendingProps), t.child = n, n.return = t; e.sibling !== null; ) e = e.sibling, n = n.sibling = Et(e, e.pendingProps), n.return = t;
    n.sibling = null;
  }
  return t.child;
}
var os, Jl, us, ss;
os = function(e, t) {
  for (var n = t.child; n !== null; ) {
    if (n.tag === 5 || n.tag === 6) e.appendChild(n.stateNode);
    else if (n.tag !== 4 && n.child !== null) {
      n.child.return = n, n = n.child;
      continue;
    }
    if (n === t) break;
    for (; n.sibling === null; ) {
      if (n.return === null || n.return === t) return;
      n = n.return;
    }
    n.sibling.return = n.return, n = n.sibling;
  }
};
Jl = function() {
};
us = function(e, t, n, r, l) {
  var a = e.memoizedProps;
  if (a !== r) {
    var o = t.stateNode;
    switch (ot(xe.current), e = null, n) {
      case "input":
        a = kl(o, a), r = kl(o, r), e = [];
        break;
      case "option":
        a = Tl(o, a), r = Tl(o, r), e = [];
        break;
      case "select":
        a = Z({}, a, { value: void 0 }), r = Z({}, r, { value: void 0 }), e = [];
        break;
      case "textarea":
        a = Nl(o, a), r = Nl(o, r), e = [];
        break;
      default:
        typeof a.onClick != "function" && typeof r.onClick == "function" && (o.onclick = hr);
    }
    Ml(n, r);
    var i, s;
    n = null;
    for (i in a) if (!r.hasOwnProperty(i) && a.hasOwnProperty(i) && a[i] != null) if (i === "style") for (s in o = a[i], o) o.hasOwnProperty(s) && (n || (n = {}), n[s] = "");
    else i !== "dangerouslySetInnerHTML" && i !== "children" && i !== "suppressContentEditableWarning" && i !== "suppressHydrationWarning" && i !== "autoFocus" && (Ut.hasOwnProperty(i) ? e || (e = []) : (e = e || []).push(i, null));
    for (i in r) {
      var d = r[i];
      if (o = a != null ? a[i] : void 0, r.hasOwnProperty(i) && d !== o && (d != null || o != null)) if (i === "style") if (o) {
        for (s in o) !o.hasOwnProperty(s) || d && d.hasOwnProperty(s) || (n || (n = {}), n[s] = "");
        for (s in d) d.hasOwnProperty(s) && o[s] !== d[s] && (n || (n = {}), n[s] = d[s]);
      } else n || (e || (e = []), e.push(i, n)), n = d;
      else i === "dangerouslySetInnerHTML" ? (d = d ? d.__html : void 0, o = o ? o.__html : void 0, d != null && o !== d && (e = e || []).push(i, d)) : i === "children" ? o === d || typeof d != "string" && typeof d != "number" || (e = e || []).push(i, "" + d) : i !== "suppressContentEditableWarning" && i !== "suppressHydrationWarning" && (Ut.hasOwnProperty(i) ? (d != null && _e(l, i), e || o === d || (e = [])) : (e = e || []).push(i, d));
    }
    n && (e = e || []).push("style", n), l = e, (t.updateQueue = l) && (t.effectTag |= 4);
  }
};
ss = function(e, t, n, r) {
  n !== r && (t.effectTag |= 4);
};
function Qn(e, t) {
  switch (e.tailMode) {
    case "hidden":
      t = e.tail;
      for (var n = null; t !== null; ) t.alternate !== null && (n = t), t = t.sibling;
      n === null ? e.tail = null : n.sibling = null;
      break;
    case "collapsed":
      n = e.tail;
      for (var r = null; n !== null; ) n.alternate !== null && (r = n), n = n.sibling;
      r === null ? t || e.tail === null ? e.tail = null : e.tail.sibling = null : r.sibling = null;
  }
}
function Mf(e, t, n) {
  var r = t.pendingProps;
  switch (t.tag) {
    case 2:
    case 16:
    case 15:
    case 0:
    case 11:
    case 7:
    case 8:
    case 12:
    case 9:
    case 14:
      return null;
    case 1:
      return te(t.type) && yr(), null;
    case 3:
      return $t(), F(ee), F(G), n = t.stateNode, n.pendingContext && (n.context = n.pendingContext, n.pendingContext = null), e !== null && e.child !== null || !Wn(t) || (t.effectTag |= 4), Jl(t), null;
    case 5:
      Wa(t), n = ot(kn.current);
      var l = t.type;
      if (e !== null && t.stateNode != null) us(e, t, l, r, n), e.ref !== t.ref && (t.effectTag |= 128);
      else {
        if (!r) {
          if (t.stateNode === null) throw Error(h(166));
          return null;
        }
        if (e = ot(xe.current), Wn(t)) {
          r = t.stateNode, l = t.type;
          var a = t.memoizedProps;
          switch (r[Ae] = t, r[vr] = a, l) {
            case "iframe":
            case "object":
            case "embed":
              z("load", r);
              break;
            case "video":
            case "audio":
              for (e = 0; e < rn.length; e++) z(rn[e], r);
              break;
            case "source":
              z("error", r);
              break;
            case "img":
            case "image":
            case "link":
              z("error", r), z("load", r);
              break;
            case "form":
              z("reset", r), z("submit", r);
              break;
            case "details":
              z("toggle", r);
              break;
            case "input":
              hi(r, a), z("invalid", r), _e(n, "onChange");
              break;
            case "select":
              r._wrapperState = { wasMultiple: !!a.multiple }, z("invalid", r), _e(n, "onChange");
              break;
            case "textarea":
              gi(r, a), z("invalid", r), _e(n, "onChange");
          }
          Ml(l, a), e = null;
          for (var o in a) if (a.hasOwnProperty(o)) {
            var i = a[o];
            o === "children" ? typeof i == "string" ? r.textContent !== i && (e = ["children", i]) : typeof i == "number" && r.textContent !== "" + i && (e = ["children", "" + i]) : Ut.hasOwnProperty(o) && i != null && _e(n, o);
          }
          switch (l) {
            case "input":
              jn(r), vi(r, a, !0);
              break;
            case "textarea":
              jn(r), yi(r);
              break;
            case "select":
            case "option":
              break;
            default:
              typeof a.onClick == "function" && (r.onclick = hr);
          }
          n = e, t.updateQueue = n, n !== null && (t.effectTag |= 4);
        } else {
          switch (o = n.nodeType === 9 ? n : n.ownerDocument, e === Si && (e = nu(l)), e === Si ? l === "script" ? (e = o.createElement("div"), e.innerHTML = "<script><\/script>", e = e.removeChild(e.firstChild)) : typeof r.is == "string" ? e = o.createElement(l, { is: r.is }) : (e = o.createElement(l), l === "select" && (o = e, r.multiple ? o.multiple = !0 : r.size && (o.size = r.size))) : e = o.createElementNS(e, l), e[Ae] = t, e[vr] = r, os(e, t, !1, !1), t.stateNode = e, o = Dl(l, r), l) {
            case "iframe":
            case "object":
            case "embed":
              z(
                "load",
                e
              ), i = r;
              break;
            case "video":
            case "audio":
              for (i = 0; i < rn.length; i++) z(rn[i], e);
              i = r;
              break;
            case "source":
              z("error", e), i = r;
              break;
            case "img":
            case "image":
            case "link":
              z("error", e), z("load", e), i = r;
              break;
            case "form":
              z("reset", e), z("submit", e), i = r;
              break;
            case "details":
              z("toggle", e), i = r;
              break;
            case "input":
              hi(e, r), i = kl(e, r), z("invalid", e), _e(n, "onChange");
              break;
            case "option":
              i = Tl(e, r);
              break;
            case "select":
              e._wrapperState = { wasMultiple: !!r.multiple }, i = Z({}, r, { value: void 0 }), z("invalid", e), _e(n, "onChange");
              break;
            case "textarea":
              gi(
                e,
                r
              ), i = Nl(e, r), z("invalid", e), _e(n, "onChange");
              break;
            default:
              i = r;
          }
          Ml(l, i);
          var s = i;
          for (a in s) if (s.hasOwnProperty(a)) {
            var d = s[a];
            a === "style" ? wu(e, d) : a === "dangerouslySetInnerHTML" ? (d = d ? d.__html : void 0, d != null && ru(e, d)) : a === "children" ? typeof d == "string" ? (l !== "textarea" || d !== "") && hn(e, d) : typeof d == "number" && hn(e, "" + d) : a !== "suppressContentEditableWarning" && a !== "suppressHydrationWarning" && a !== "autoFocus" && (Ut.hasOwnProperty(a) ? d != null && _e(n, a) : d != null && Ca(e, a, d, o));
          }
          switch (l) {
            case "input":
              jn(e), vi(e, r, !1);
              break;
            case "textarea":
              jn(e), yi(e);
              break;
            case "option":
              r.value != null && e.setAttribute("value", "" + Ze(r.value));
              break;
            case "select":
              e.multiple = !!r.multiple, n = r.value, n != null ? Dt(e, !!r.multiple, n, !1) : r.defaultValue != null && Dt(e, !!r.multiple, r.defaultValue, !0);
              break;
            default:
              typeof i.onClick == "function" && (e.onclick = hr);
          }
          Tu(l, r) && (t.effectTag |= 4);
        }
        t.ref !== null && (t.effectTag |= 128);
      }
      return null;
    case 6:
      if (e && t.stateNode != null) ss(e, t, e.memoizedProps, r);
      else {
        if (typeof r != "string" && t.stateNode === null) throw Error(h(166));
        n = ot(kn.current), ot(xe.current), Wn(t) ? (n = t.stateNode, r = t.memoizedProps, n[Ae] = t, n.nodeValue !== r && (t.effectTag |= 4)) : (n = (n.nodeType === 9 ? n : n.ownerDocument).createTextNode(r), n[Ae] = t, t.stateNode = n);
      }
      return null;
    case 13:
      return F(L), r = t.memoizedState, t.effectTag & 64 ? (t.expirationTime = n, t) : (n = r !== null, r = !1, e === null ? t.memoizedProps.fallback !== void 0 && Wn(t) : (l = e.memoizedState, r = l !== null, n || l === null || (l = e.child.sibling, l !== null && (a = t.firstEffect, a !== null ? (t.firstEffect = l, l.nextEffect = a) : (t.firstEffect = t.lastEffect = l, l.nextEffect = null), l.effectTag = 8))), n && !r && t.mode & 2 && (e === null && t.memoizedProps.unstable_avoidThisFallback !== !0 || L.current & 1 ? B === pt && (B = Ir) : ((B === pt || B === Ir) && (B = Wr), Sn !== 0 && ue !== null && (ct(ue, ne), Os(ue, Sn)))), (n || r) && (t.effectTag |= 4), null);
    case 4:
      return $t(), Jl(t), null;
    case 10:
      return Va(t), null;
    case 17:
      return te(t.type) && yr(), null;
    case 19:
      if (F(L), r = t.memoizedState, r === null) return null;
      if (l = (t.effectTag & 64) !== 0, a = r.rendering, a === null) {
        if (l) Qn(r, !1);
        else if (B !== pt || e !== null && e.effectTag & 64) for (a = t.child; a !== null; ) {
          if (e = xr(a), e !== null) {
            for (t.effectTag |= 64, Qn(r, !1), l = e.updateQueue, l !== null && (t.updateQueue = l, t.effectTag |= 4), r.lastEffect === null && (t.firstEffect = null), t.lastEffect = r.lastEffect, r = t.child; r !== null; ) l = r, a = n, l.effectTag &= 2, l.nextEffect = null, l.firstEffect = null, l.lastEffect = null, e = l.alternate, e === null ? (l.childExpirationTime = 0, l.expirationTime = a, l.child = null, l.memoizedProps = null, l.memoizedState = null, l.updateQueue = null, l.dependencies = null) : (l.childExpirationTime = e.childExpirationTime, l.expirationTime = e.expirationTime, l.child = e.child, l.memoizedProps = e.memoizedProps, l.memoizedState = e.memoizedState, l.updateQueue = e.updateQueue, a = e.dependencies, l.dependencies = a === null ? null : { expirationTime: a.expirationTime, firstContext: a.firstContext, responders: a.responders }), r = r.sibling;
            return U(L, L.current & 1 | 2), t.child;
          }
          a = a.sibling;
        }
      } else {
        if (!l) if (e = xr(a), e !== null) {
          if (t.effectTag |= 64, l = !0, n = e.updateQueue, n !== null && (t.updateQueue = n, t.effectTag |= 4), Qn(r, !0), r.tail === null && r.tailMode === "hidden" && !a.alternate) return t = t.lastEffect = r.lastEffect, t !== null && (t.nextEffect = null), null;
        } else 2 * fe() - r.renderingStartTime > r.tailExpiration && 1 < n && (t.effectTag |= 64, l = !0, Qn(r, !1), t.expirationTime = t.childExpirationTime = n - 1);
        r.isBackwards ? (a.sibling = t.child, t.child = a) : (n = r.last, n !== null ? n.sibling = a : t.child = a, r.last = a);
      }
      return r.tail !== null ? (r.tailExpiration === 0 && (r.tailExpiration = fe() + 500), n = r.tail, r.rendering = n, r.tail = n.sibling, r.lastEffect = t.lastEffect, r.renderingStartTime = fe(), n.sibling = null, t = L.current, U(L, l ? t & 1 | 2 : t & 1), n) : null;
  }
  throw Error(h(
    156,
    t.tag
  ));
}
function Df(e) {
  switch (e.tag) {
    case 1:
      te(e.type) && yr();
      var t = e.effectTag;
      return t & 4096 ? (e.effectTag = t & -4097 | 64, e) : null;
    case 3:
      if ($t(), F(ee), F(G), t = e.effectTag, t & 64) throw Error(h(285));
      return e.effectTag = t & -4097 | 64, e;
    case 5:
      return Wa(e), null;
    case 13:
      return F(L), t = e.effectTag, t & 4096 ? (e.effectTag = t & -4097 | 64, e) : null;
    case 19:
      return F(L), null;
    case 4:
      return $t(), null;
    case 10:
      return Va(e), null;
    default:
      return null;
  }
}
function Za(e, t) {
  return { value: e, source: t, stack: xa(t) };
}
var Ff = typeof WeakSet == "function" ? WeakSet : Set;
function Zl(e, t) {
  var n = t.source, r = t.stack;
  r === null && n !== null && (r = xa(n)), n !== null && Fe(n.type), t = t.value, e !== null && e.tag === 1 && Fe(e.type);
  try {
    console.error(t);
  } catch (l) {
    setTimeout(function() {
      throw l;
    });
  }
}
function zf(e, t) {
  try {
    t.props = e.memoizedProps, t.state = e.memoizedState, t.componentWillUnmount();
  } catch (n) {
    ht(e, n);
  }
}
function ao(e) {
  var t = e.ref;
  if (t !== null) if (typeof t == "function") try {
    t(null);
  } catch (n) {
    ht(e, n);
  }
  else t.current = null;
}
function Lf(e, t) {
  switch (t.tag) {
    case 0:
    case 11:
    case 15:
    case 22:
      return;
    case 1:
      if (t.effectTag & 256 && e !== null) {
        var n = e.memoizedProps, r = e.memoizedState;
        e = t.stateNode, t = e.getSnapshotBeforeUpdate(t.elementType === t.type ? n : he(t.type, n), r), e.__reactInternalSnapshotBeforeUpdate = t;
      }
      return;
    case 3:
    case 5:
    case 6:
    case 4:
    case 17:
      return;
  }
  throw Error(h(163));
}
function cs(e, t) {
  if (t = t.updateQueue, t = t !== null ? t.lastEffect : null, t !== null) {
    var n = t = t.next;
    do {
      if ((n.tag & e) === e) {
        var r = n.destroy;
        n.destroy = void 0, r !== void 0 && r();
      }
      n = n.next;
    } while (n !== t);
  }
}
function fs(e, t) {
  if (t = t.updateQueue, t = t !== null ? t.lastEffect : null, t !== null) {
    var n = t = t.next;
    do {
      if ((n.tag & e) === e) {
        var r = n.create;
        n.destroy = r();
      }
      n = n.next;
    } while (n !== t);
  }
}
function jf(e, t, n) {
  switch (n.tag) {
    case 0:
    case 11:
    case 15:
    case 22:
      fs(3, n);
      return;
    case 1:
      if (e = n.stateNode, n.effectTag & 4) if (t === null) e.componentDidMount();
      else {
        var r = n.elementType === n.type ? t.memoizedProps : he(n.type, t.memoizedProps);
        e.componentDidUpdate(r, t.memoizedState, e.__reactInternalSnapshotBeforeUpdate);
      }
      t = n.updateQueue, t !== null && Wi(n, t, e);
      return;
    case 3:
      if (t = n.updateQueue, t !== null) {
        if (e = null, n.child !== null) switch (n.child.tag) {
          case 5:
            e = n.child.stateNode;
            break;
          case 1:
            e = n.child.stateNode;
        }
        Wi(n, t, e);
      }
      return;
    case 5:
      e = n.stateNode, t === null && n.effectTag & 4 && Tu(n.type, n.memoizedProps) && e.focus();
      return;
    case 6:
      return;
    case 4:
      return;
    case 12:
      return;
    case 13:
      n.memoizedState === null && (n = n.alternate, n !== null && (n = n.memoizedState, n !== null && (n = n.dehydrated, n !== null && gu(n))));
      return;
    case 19:
    case 17:
    case 20:
    case 21:
      return;
  }
  throw Error(h(163));
}
function io(e, t, n) {
  switch (typeof aa == "function" && aa(t), t.tag) {
    case 0:
    case 11:
    case 14:
    case 15:
    case 22:
      if (e = t.updateQueue, e !== null && (e = e.lastEffect, e !== null)) {
        var r = e.next;
        be(97 < n ? 97 : n, function() {
          var l = r;
          do {
            var a = l.destroy;
            if (a !== void 0) {
              var o = t;
              try {
                a();
              } catch (i) {
                ht(o, i);
              }
            }
            l = l.next;
          } while (l !== r);
        });
      }
      break;
    case 1:
      ao(t), n = t.stateNode, typeof n.componentWillUnmount == "function" && zf(t, n);
      break;
    case 5:
      ao(t);
      break;
    case 4:
      ps(e, t, n);
  }
}
function ds(e) {
  var t = e.alternate;
  e.return = null, e.child = null, e.memoizedState = null, e.updateQueue = null, e.dependencies = null, e.alternate = null, e.firstEffect = null, e.lastEffect = null, e.pendingProps = null, e.memoizedProps = null, e.stateNode = null, t !== null && ds(t);
}
function oo(e) {
  return e.tag === 5 || e.tag === 3 || e.tag === 4;
}
function uo(e) {
  e: {
    for (var t = e.return; t !== null; ) {
      if (oo(t)) {
        var n = t;
        break e;
      }
      t = t.return;
    }
    throw Error(h(160));
  }
  switch (t = n.stateNode, n.tag) {
    case 5:
      var r = !1;
      break;
    case 3:
      t = t.containerInfo, r = !0;
      break;
    case 4:
      t = t.containerInfo, r = !0;
      break;
    default:
      throw Error(h(161));
  }
  n.effectTag & 16 && (hn(t, ""), n.effectTag &= -17);
  e: t: for (n = e; ; ) {
    for (; n.sibling === null; ) {
      if (n.return === null || oo(n.return)) {
        n = null;
        break e;
      }
      n = n.return;
    }
    for (n.sibling.return = n.return, n = n.sibling; n.tag !== 5 && n.tag !== 6 && n.tag !== 18; ) {
      if (n.effectTag & 2 || n.child === null || n.tag === 4) continue t;
      n.child.return = n, n = n.child;
    }
    if (!(n.effectTag & 2)) {
      n = n.stateNode;
      break e;
    }
  }
  r ? ql(e, n, t) : bl(e, n, t);
}
function ql(e, t, n) {
  var r = e.tag, l = r === 5 || r === 6;
  if (l) e = l ? e.stateNode : e.stateNode.instance, t ? n.nodeType === 8 ? n.parentNode.insertBefore(e, t) : n.insertBefore(e, t) : (n.nodeType === 8 ? (t = n.parentNode, t.insertBefore(e, n)) : (t = n, t.appendChild(e)), n = n._reactRootContainer, n != null || t.onclick !== null || (t.onclick = hr));
  else if (r !== 4 && (e = e.child, e !== null)) for (ql(e, t, n), e = e.sibling; e !== null; ) ql(e, t, n), e = e.sibling;
}
function bl(e, t, n) {
  var r = e.tag, l = r === 5 || r === 6;
  if (l) e = l ? e.stateNode : e.stateNode.instance, t ? n.insertBefore(e, t) : n.appendChild(e);
  else if (r !== 4 && (e = e.child, e !== null)) for (bl(e, t, n), e = e.sibling; e !== null; ) bl(e, t, n), e = e.sibling;
}
function ps(e, t, n) {
  for (var r = t, l = !1, a, o; ; ) {
    if (!l) {
      l = r.return;
      e: for (; ; ) {
        if (l === null) throw Error(h(160));
        switch (a = l.stateNode, l.tag) {
          case 5:
            o = !1;
            break e;
          case 3:
            a = a.containerInfo, o = !0;
            break e;
          case 4:
            a = a.containerInfo, o = !0;
            break e;
        }
        l = l.return;
      }
      l = !0;
    }
    if (r.tag === 5 || r.tag === 6) {
      e: for (var i = e, s = r, d = n, v = s; ; ) if (io(i, v, d), v.child !== null && v.tag !== 4) v.child.return = v, v = v.child;
      else {
        if (v === s) break e;
        for (; v.sibling === null; ) {
          if (v.return === null || v.return === s) break e;
          v = v.return;
        }
        v.sibling.return = v.return, v = v.sibling;
      }
      o ? (i = a, s = r.stateNode, i.nodeType === 8 ? i.parentNode.removeChild(s) : i.removeChild(s)) : a.removeChild(r.stateNode);
    } else if (r.tag === 4) {
      if (r.child !== null) {
        a = r.stateNode.containerInfo, o = !0, r.child.return = r, r = r.child;
        continue;
      }
    } else if (io(e, r, n), r.child !== null) {
      r.child.return = r, r = r.child;
      continue;
    }
    if (r === t) break;
    for (; r.sibling === null; ) {
      if (r.return === null || r.return === t) return;
      r = r.return, r.tag === 4 && (l = !1);
    }
    r.sibling.return = r.return, r = r.sibling;
  }
}
function fl(e, t) {
  switch (t.tag) {
    case 0:
    case 11:
    case 14:
    case 15:
    case 22:
      cs(3, t);
      return;
    case 1:
      return;
    case 5:
      var n = t.stateNode;
      if (n != null) {
        var r = t.memoizedProps, l = e !== null ? e.memoizedProps : r;
        e = t.type;
        var a = t.updateQueue;
        if (t.updateQueue = null, a !== null) {
          for (n[vr] = r, e === "input" && r.type === "radio" && r.name != null && bo(n, r), Dl(e, l), t = Dl(e, r), l = 0; l < a.length; l += 2) {
            var o = a[l], i = a[l + 1];
            o === "style" ? wu(n, i) : o === "dangerouslySetInnerHTML" ? ru(n, i) : o === "children" ? hn(n, i) : Ca(n, o, i, t);
          }
          switch (e) {
            case "input":
              xl(n, r);
              break;
            case "textarea":
              eu(n, r);
              break;
            case "select":
              t = n._wrapperState.wasMultiple, n._wrapperState.wasMultiple = !!r.multiple, e = r.value, e != null ? Dt(n, !!r.multiple, e, !1) : t !== !!r.multiple && (r.defaultValue != null ? Dt(n, !!r.multiple, r.defaultValue, !0) : Dt(n, !!r.multiple, r.multiple ? [] : "", !1));
          }
        }
      }
      return;
    case 6:
      if (t.stateNode === null) throw Error(h(162));
      t.stateNode.nodeValue = t.memoizedProps;
      return;
    case 3:
      t = t.stateNode, t.hydrate && (t.hydrate = !1, gu(t.containerInfo));
      return;
    case 12:
      return;
    case 13:
      if (n = t, t.memoizedState === null ? r = !1 : (r = !0, n = t.child, ei = fe()), n !== null) e: for (e = n; ; ) {
        if (e.tag === 5) a = e.stateNode, r ? (a = a.style, typeof a.setProperty == "function" ? a.setProperty("display", "none", "important") : a.display = "none") : (a = e.stateNode, l = e.memoizedProps.style, l = l != null && l.hasOwnProperty("display") ? l.display : null, a.style.display = Cu("display", l));
        else if (e.tag === 6) e.stateNode.nodeValue = r ? "" : e.memoizedProps;
        else if (e.tag === 13 && e.memoizedState !== null && e.memoizedState.dehydrated === null) {
          a = e.child.sibling, a.return = e, e = a;
          continue;
        } else if (e.child !== null) {
          e.child.return = e, e = e.child;
          continue;
        }
        if (e === n) break;
        for (; e.sibling === null; ) {
          if (e.return === null || e.return === n) break e;
          e = e.return;
        }
        e.sibling.return = e.return, e = e.sibling;
      }
      so(t);
      return;
    case 19:
      so(t);
      return;
    case 17:
      return;
  }
  throw Error(h(163));
}
function so(e) {
  var t = e.updateQueue;
  if (t !== null) {
    e.updateQueue = null;
    var n = e.stateNode;
    n === null && (n = e.stateNode = new Ff()), t.forEach(function(r) {
      var l = Yf.bind(null, e, r);
      n.has(r) || (n.add(r), r.then(l, l));
    });
  }
}
var Uf = typeof WeakMap == "function" ? WeakMap : Map;
function ms(e, t, n) {
  n = Ye(n, null), n.tag = 3, n.payload = { element: null };
  var r = t.value;
  return n.callback = function() {
    Dr || (Dr = !0, ea = r), Zl(e, t);
  }, n;
}
function hs(e, t, n) {
  n = Ye(n, null), n.tag = 3;
  var r = e.type.getDerivedStateFromError;
  if (typeof r == "function") {
    var l = t.value;
    n.payload = function() {
      return Zl(e, t), r(l);
    };
  }
  var a = e.stateNode;
  return a !== null && typeof a.componentDidCatch == "function" && (n.callback = function() {
    typeof r != "function" && (Ge === null ? Ge = /* @__PURE__ */ new Set([this]) : Ge.add(this), Zl(e, t));
    var o = t.stack;
    this.componentDidCatch(t.value, { componentStack: o !== null ? o : "" });
  }), n;
}
var Af = Math.ceil, _r = ve.ReactCurrentDispatcher, vs = ve.ReactCurrentOwner, $ = 0, qa = 8, ge = 16, Te = 32, pt = 0, Or = 1, gs = 2, Ir = 3, Wr = 4, ba = 5, S = $, ue = null, N = null, ne = 0, B = pt, Qr = null, Re = 1073741823, xn = 1073741823, Rr = null, Sn = 0, Mr = !1, ei = 0, ys = 500, w = null, Dr = !1, ea = null, Ge = null, Fr = !1, pn = null, an = 90, ut = null, mn = 0, ta = null, lr = 0;
function Se() {
  return (S & (ge | Te)) !== $ ? 1073741821 - (fe() / 10 | 0) : lr !== 0 ? lr : lr = 1073741821 - (fe() / 10 | 0);
}
function mt(e, t, n) {
  if (t = t.mode, !(t & 2)) return 1073741823;
  var r = Br();
  if (!(t & 4)) return r === 99 ? 1073741823 : 1073741822;
  if ((S & ge) !== $) return ne;
  if (n !== null) e = nr(e, n.timeoutMs | 0 || 5e3, 250);
  else switch (r) {
    case 99:
      e = 1073741823;
      break;
    case 98:
      e = nr(e, 150, 100);
      break;
    case 97:
    case 96:
      e = nr(e, 5e3, 250);
      break;
    case 95:
      e = 2;
      break;
    default:
      throw Error(h(326));
  }
  return ue !== null && e === ne && --e, e;
}
function Je(e, t) {
  if (50 < mn) throw mn = 0, ta = null, Error(h(185));
  if (e = Kr(e, t), e !== null) {
    var n = Br();
    t === 1073741823 ? (S & qa) !== $ && (S & (ge | Te)) === $ ? na(e) : (se(e), S === $ && Ne()) : se(e), (S & 4) === $ || n !== 98 && n !== 99 || (ut === null ? ut = /* @__PURE__ */ new Map([[e, t]]) : (n = ut.get(e), (n === void 0 || n > t) && ut.set(e, t)));
  }
}
function Kr(e, t) {
  e.expirationTime < t && (e.expirationTime = t);
  var n = e.alternate;
  n !== null && n.expirationTime < t && (n.expirationTime = t);
  var r = e.return, l = null;
  if (r === null && e.tag === 3) l = e.stateNode;
  else for (; r !== null; ) {
    if (n = r.alternate, r.childExpirationTime < t && (r.childExpirationTime = t), n !== null && n.childExpirationTime < t && (n.childExpirationTime = t), r.return === null && r.tag === 3) {
      l = r.stateNode;
      break;
    }
    r = r.return;
  }
  return l !== null && (ue === l && (Yr(t), B === Wr && ct(l, ne)), Os(l, t)), l;
}
function ar(e) {
  var t = e.lastExpiredTime;
  if (t !== 0 || (t = e.firstPendingTime, !_s(e, t))) return t;
  var n = e.lastPingedTime;
  return e = e.nextKnownPendingLevel, e = n > e ? n : e, 2 >= e && t !== e ? 0 : e;
}
function se(e) {
  if (e.lastExpiredTime !== 0) e.callbackExpirationTime = 1073741823, e.callbackPriority = 99, e.callbackNode = Bi(na.bind(null, e));
  else {
    var t = ar(e), n = e.callbackNode;
    if (t === 0) n !== null && (e.callbackNode = null, e.callbackExpirationTime = 0, e.callbackPriority = 90);
    else {
      var r = Se();
      if (t === 1073741823 ? r = 99 : t === 1 || t === 2 ? r = 95 : (r = 10 * (1073741821 - t) - 10 * (1073741821 - r), r = 0 >= r ? 99 : 250 >= r ? 98 : 5250 >= r ? 97 : 95), n !== null) {
        var l = e.callbackPriority;
        if (e.callbackExpirationTime === t && l >= r) return;
        n !== Wu && Au(n);
      }
      e.callbackExpirationTime = t, e.callbackPriority = r, t = t === 1073741823 ? Bi(na.bind(null, e)) : Ku(r, Es.bind(null, e), { timeout: 10 * (1073741821 - t) - fe() }), e.callbackNode = t;
    }
  }
}
function Es(e, t) {
  if (lr = 0, t) return t = Se(), ia(e, t), se(e), null;
  var n = ar(e);
  if (n !== 0) {
    if (t = e.callbackNode, (S & (ge | Te)) !== $) throw Error(h(327));
    if (Kt(), e === ue && n === ne || st(e, n), N !== null) {
      var r = S;
      S |= ge;
      var l = xs();
      do
        try {
          Bf();
          break;
        } catch (i) {
          ks(e, i);
        }
      while (!0);
      if (Aa(), S = r, _r.current = l, B === Or) throw t = Qr, st(e, n), ct(e, n), se(e), t;
      if (N === null) switch (l = e.finishedWork = e.current.alternate, e.finishedExpirationTime = n, r = B, ue = null, r) {
        case pt:
        case Or:
          throw Error(h(345));
        case gs:
          ia(e, 2 < n ? 2 : n);
          break;
        case Ir:
          if (ct(e, n), r = e.lastSuspendedTime, n === r && (e.nextKnownPendingLevel = ra(l)), Re === 1073741823 && (l = ei + ys - fe(), 10 < l)) {
            if (Mr) {
              var a = e.lastPingedTime;
              if (a === 0 || a >= n) {
                e.lastPingedTime = n, st(e, n);
                break;
              }
            }
            if (a = ar(e), a !== 0 && a !== n) break;
            if (r !== 0 && r !== n) {
              e.lastPingedTime = r;
              break;
            }
            e.timeoutHandle = al(lt.bind(null, e), l);
            break;
          }
          lt(e);
          break;
        case Wr:
          if (ct(e, n), r = e.lastSuspendedTime, n === r && (e.nextKnownPendingLevel = ra(l)), Mr && (l = e.lastPingedTime, l === 0 || l >= n)) {
            e.lastPingedTime = n, st(e, n);
            break;
          }
          if (l = ar(e), l !== 0 && l !== n) break;
          if (r !== 0 && r !== n) {
            e.lastPingedTime = r;
            break;
          }
          if (xn !== 1073741823 ? r = 10 * (1073741821 - xn) - fe() : Re === 1073741823 ? r = 0 : (r = 10 * (1073741821 - Re) - 5e3, l = fe(), n = 10 * (1073741821 - n) - l, r = l - r, 0 > r && (r = 0), r = (120 > r ? 120 : 480 > r ? 480 : 1080 > r ? 1080 : 1920 > r ? 1920 : 3e3 > r ? 3e3 : 4320 > r ? 4320 : 1960 * Af(r / 1960)) - r, n < r && (r = n)), 10 < r) {
            e.timeoutHandle = al(lt.bind(null, e), r);
            break;
          }
          lt(e);
          break;
        case ba:
          if (Re !== 1073741823 && Rr !== null) {
            a = Re;
            var o = Rr;
            if (r = o.busyMinDurationMs | 0, 0 >= r ? r = 0 : (l = o.busyDelayMs | 0, a = fe() - (10 * (1073741821 - a) - (o.timeoutMs | 0 || 5e3)), r = a <= l ? 0 : l + r - a), 10 < r) {
              ct(e, n), e.timeoutHandle = al(lt.bind(null, e), r);
              break;
            }
          }
          lt(e);
          break;
        default:
          throw Error(h(329));
      }
      if (se(e), e.callbackNode === t) return Es.bind(null, e);
    }
  }
  return null;
}
function na(e) {
  var t = e.lastExpiredTime;
  if (t = t !== 0 ? t : 1073741823, (S & (ge | Te)) !== $) throw Error(h(327));
  if (Kt(), e === ue && t === ne || st(e, t), N !== null) {
    var n = S;
    S |= ge;
    var r = xs();
    do
      try {
        Hf();
        break;
      } catch (l) {
        ks(e, l);
      }
    while (!0);
    if (Aa(), S = n, _r.current = r, B === Or) throw n = Qr, st(e, t), ct(e, t), se(e), n;
    if (N !== null) throw Error(h(261));
    e.finishedWork = e.current.alternate, e.finishedExpirationTime = t, ue = null, lt(e), se(e);
  }
  return null;
}
function Vf() {
  if (ut !== null) {
    var e = ut;
    ut = null, e.forEach(function(t, n) {
      ia(n, t), se(n);
    }), Ne();
  }
}
function Cs(e, t) {
  var n = S;
  S |= 1;
  try {
    return e(t);
  } finally {
    S = n, S === $ && Ne();
  }
}
function ws(e, t) {
  var n = S;
  S &= -2, S |= qa;
  try {
    return e(t);
  } finally {
    S = n, S === $ && Ne();
  }
}
function st(e, t) {
  e.finishedWork = null, e.finishedExpirationTime = 0;
  var n = e.timeoutHandle;
  if (n !== -1 && (e.timeoutHandle = -1, Uc(n)), N !== null) for (n = N.return; n !== null; ) {
    var r = n;
    switch (r.tag) {
      case 1:
        r = r.type.childContextTypes, r != null && yr();
        break;
      case 3:
        $t(), F(ee), F(G);
        break;
      case 5:
        Wa(r);
        break;
      case 4:
        $t();
        break;
      case 13:
        F(L);
        break;
      case 19:
        F(L);
        break;
      case 10:
        Va(r);
    }
    n = n.return;
  }
  ue = e, N = Et(e.current, null), ne = t, B = pt, Qr = null, xn = Re = 1073741823, Rr = null, Sn = 0, Mr = !1;
}
function ks(e, t) {
  do {
    try {
      if (Aa(), rr.current = Pr, Sr) for (var n = H.memoizedState; n !== null; ) {
        var r = n.queue;
        r !== null && (r.pending = null), n = n.next;
      }
      if (He = 0, X = Y = H = null, Sr = !1, N === null || N.return === null) return B = Or, Qr = t, N = null;
      e: {
        var l = e, a = N.return, o = N, i = t;
        if (t = ne, o.effectTag |= 2048, o.firstEffect = o.lastEffect = null, i !== null && typeof i == "object" && typeof i.then == "function") {
          var s = i;
          if (!(o.mode & 2)) {
            var d = o.alternate;
            d ? (o.updateQueue = d.updateQueue, o.memoizedState = d.memoizedState, o.expirationTime = d.expirationTime) : (o.updateQueue = null, o.memoizedState = null);
          }
          var v = (L.current & 1) !== 0, E = a;
          do {
            var P;
            if (P = E.tag === 13) {
              var R = E.memoizedState;
              if (R !== null) P = R.dehydrated !== null;
              else {
                var b = E.memoizedProps;
                P = b.fallback === void 0 ? !1 : b.unstable_avoidThisFallback !== !0 ? !0 : !v;
              }
            }
            if (P) {
              var A = E.updateQueue;
              if (A === null) {
                var f = /* @__PURE__ */ new Set();
                f.add(s), E.updateQueue = f;
              } else A.add(s);
              if (!(E.mode & 2)) {
                if (E.effectTag |= 64, o.effectTag &= -2981, o.tag === 1) if (o.alternate === null) o.tag = 17;
                else {
                  var c = Ye(1073741823, null);
                  c.tag = 2, Xe(o, c);
                }
                o.expirationTime = 1073741823;
                break e;
              }
              i = void 0, o = t;
              var p = l.pingCache;
              if (p === null ? (p = l.pingCache = new Uf(), i = /* @__PURE__ */ new Set(), p.set(s, i)) : (i = p.get(s), i === void 0 && (i = /* @__PURE__ */ new Set(), p.set(s, i))), !i.has(o)) {
                i.add(o);
                var m = Kf.bind(null, l, s, o);
                s.then(m, m);
              }
              E.effectTag |= 4096, E.expirationTime = t;
              break e;
            }
            E = E.return;
          } while (E !== null);
          i = Error((Fe(o.type) || "A React component") + ` suspended while rendering, but no fallback UI was specified.

Add a <Suspense fallback=...> component higher in the tree to provide a loading indicator or placeholder to display.` + xa(o));
        }
        B !== ba && (B = gs), i = Za(i, o), E = a;
        do {
          switch (E.tag) {
            case 3:
              s = i, E.effectTag |= 4096, E.expirationTime = t;
              var g = ms(E, s, t);
              $i(E, g);
              break e;
            case 1:
              s = i;
              var C = E.type, k = E.stateNode;
              if (!(E.effectTag & 64) && (typeof C.getDerivedStateFromError == "function" || k !== null && typeof k.componentDidCatch == "function" && (Ge === null || !Ge.has(k)))) {
                E.effectTag |= 4096, E.expirationTime = t;
                var _ = hs(E, s, t);
                $i(E, _);
                break e;
              }
          }
          E = E.return;
        } while (E !== null);
      }
      N = Ns(N);
    } catch (O) {
      t = O;
      continue;
    }
    break;
  } while (!0);
}
function xs() {
  var e = _r.current;
  return _r.current = Pr, e === null ? Pr : e;
}
function Ss(e, t) {
  e < Re && 2 < e && (Re = e), t !== null && e < xn && 2 < e && (xn = e, Rr = t);
}
function Yr(e) {
  e > Sn && (Sn = e);
}
function Hf() {
  for (; N !== null; ) N = Ts(N);
}
function Bf() {
  for (; N !== null && !Nf(); ) N = Ts(N);
}
function Ts(e) {
  var t = Ps(e.alternate, e, ne);
  return e.memoizedProps = e.pendingProps, t === null && (t = Ns(e)), vs.current = null, t;
}
function Ns(e) {
  N = e;
  do {
    var t = N.alternate;
    if (e = N.return, N.effectTag & 2048) {
      if (t = Df(N), t !== null) return t.effectTag &= 2047, t;
      e !== null && (e.firstEffect = e.lastEffect = null, e.effectTag |= 2048);
    } else {
      if (t = Mf(t, N, ne), ne === 1 || N.childExpirationTime !== 1) {
        for (var n = 0, r = N.child; r !== null; ) {
          var l = r.expirationTime, a = r.childExpirationTime;
          l > n && (n = l), a > n && (n = a), r = r.sibling;
        }
        N.childExpirationTime = n;
      }
      if (t !== null) return t;
      e !== null && !(e.effectTag & 2048) && (e.firstEffect === null && (e.firstEffect = N.firstEffect), N.lastEffect !== null && (e.lastEffect !== null && (e.lastEffect.nextEffect = N.firstEffect), e.lastEffect = N.lastEffect), 1 < N.effectTag && (e.lastEffect !== null ? e.lastEffect.nextEffect = N : e.firstEffect = N, e.lastEffect = N));
    }
    if (t = N.sibling, t !== null) return t;
    N = e;
  } while (N !== null);
  return B === pt && (B = ba), null;
}
function ra(e) {
  var t = e.expirationTime;
  return e = e.childExpirationTime, t > e ? t : e;
}
function lt(e) {
  var t = Br();
  return be(99, $f.bind(null, e, t)), null;
}
function $f(e, t) {
  do
    Kt();
  while (pn !== null);
  if ((S & (ge | Te)) !== $) throw Error(h(327));
  var n = e.finishedWork, r = e.finishedExpirationTime;
  if (n === null) return null;
  if (e.finishedWork = null, e.finishedExpirationTime = 0, n === e.current) throw Error(h(177));
  e.callbackNode = null, e.callbackExpirationTime = 0, e.callbackPriority = 90, e.nextKnownPendingLevel = 0;
  var l = ra(n);
  if (e.firstPendingTime = l, r <= e.lastSuspendedTime ? e.firstSuspendedTime = e.lastSuspendedTime = e.nextKnownPendingLevel = 0 : r <= e.firstSuspendedTime && (e.firstSuspendedTime = r - 1), r <= e.lastPingedTime && (e.lastPingedTime = 0), r <= e.lastExpiredTime && (e.lastExpiredTime = 0), e === ue && (N = ue = null, ne = 0), 1 < n.effectTag ? n.lastEffect !== null ? (n.lastEffect.nextEffect = n, l = n.firstEffect) : l = n : l = n.firstEffect, l !== null) {
    var a = S;
    S |= Te, vs.current = null, rl = Jn;
    var o = Pi();
    if (zl(o)) {
      if ("selectionStart" in o) var i = { start: o.selectionStart, end: o.selectionEnd };
      else e: {
        i = (i = o.ownerDocument) && i.defaultView || window;
        var s = i.getSelection && i.getSelection();
        if (s && s.rangeCount !== 0) {
          i = s.anchorNode;
          var d = s.anchorOffset, v = s.focusNode;
          s = s.focusOffset;
          try {
            i.nodeType, v.nodeType;
          } catch {
            i = null;
            break e;
          }
          var E = 0, P = -1, R = -1, b = 0, A = 0, f = o, c = null;
          t: for (; ; ) {
            for (var p; f !== i || d !== 0 && f.nodeType !== 3 || (P = E + d), f !== v || s !== 0 && f.nodeType !== 3 || (R = E + s), f.nodeType === 3 && (E += f.nodeValue.length), (p = f.firstChild) !== null; )
              c = f, f = p;
            for (; ; ) {
              if (f === o) break t;
              if (c === i && ++b === d && (P = E), c === v && ++A === s && (R = E), (p = f.nextSibling) !== null) break;
              f = c, c = f.parentNode;
            }
            f = p;
          }
          i = P === -1 || R === -1 ? null : { start: P, end: R };
        } else i = null;
      }
      i = i || { start: 0, end: 0 };
    } else i = null;
    ll = { activeElementDetached: null, focusedElem: o, selectionRange: i }, Jn = !1, w = l;
    do
      try {
        Wf();
      } catch (T) {
        if (w === null) throw Error(h(330));
        ht(w, T), w = w.nextEffect;
      }
    while (w !== null);
    w = l;
    do
      try {
        for (o = e, i = t; w !== null; ) {
          var m = w.effectTag;
          if (m & 16 && hn(w.stateNode, ""), m & 128) {
            var g = w.alternate;
            if (g !== null) {
              var C = g.ref;
              C !== null && (typeof C == "function" ? C(null) : C.current = null);
            }
          }
          switch (m & 1038) {
            case 2:
              uo(w), w.effectTag &= -3;
              break;
            case 6:
              uo(w), w.effectTag &= -3, fl(w.alternate, w);
              break;
            case 1024:
              w.effectTag &= -1025;
              break;
            case 1028:
              w.effectTag &= -1025, fl(w.alternate, w);
              break;
            case 4:
              fl(w.alternate, w);
              break;
            case 8:
              d = w, ps(o, d, i), ds(d);
          }
          w = w.nextEffect;
        }
      } catch (T) {
        if (w === null) throw Error(h(330));
        ht(w, T), w = w.nextEffect;
      }
    while (w !== null);
    if (C = ll, g = Pi(), m = C.focusedElem, i = C.selectionRange, g !== m && m && m.ownerDocument && ku(m.ownerDocument.documentElement, m)) {
      for (i !== null && zl(m) && (g = i.start, C = i.end, C === void 0 && (C = g), "selectionStart" in m ? (m.selectionStart = g, m.selectionEnd = Math.min(C, m.value.length)) : (C = (g = m.ownerDocument || document) && g.defaultView || window, C.getSelection && (C = C.getSelection(), d = m.textContent.length, o = Math.min(i.start, d), i = i.end === void 0 ? o : Math.min(i.end, d), !C.extend && o > i && (d = i, i = o, o = d), d = Ni(m, o), v = Ni(m, i), d && v && (C.rangeCount !== 1 || C.anchorNode !== d.node || C.anchorOffset !== d.offset || C.focusNode !== v.node || C.focusOffset !== v.offset) && (g = g.createRange(), g.setStart(d.node, d.offset), C.removeAllRanges(), o > i ? (C.addRange(g), C.extend(v.node, v.offset)) : (g.setEnd(v.node, v.offset), C.addRange(g)))))), g = [], C = m; C = C.parentNode; ) C.nodeType === 1 && g.push({
        element: C,
        left: C.scrollLeft,
        top: C.scrollTop
      });
      for (typeof m.focus == "function" && m.focus(), m = 0; m < g.length; m++) C = g[m], C.element.scrollLeft = C.left, C.element.scrollTop = C.top;
    }
    Jn = !!rl, ll = rl = null, e.current = n, w = l;
    do
      try {
        for (m = e; w !== null; ) {
          var k = w.effectTag;
          if (k & 36 && jf(m, w.alternate, w), k & 128) {
            g = void 0;
            var _ = w.ref;
            if (_ !== null) {
              var O = w.stateNode;
              switch (w.tag) {
                case 5:
                  g = O;
                  break;
                default:
                  g = O;
              }
              typeof _ == "function" ? _(g) : _.current = g;
            }
          }
          w = w.nextEffect;
        }
      } catch (T) {
        if (w === null) throw Error(h(330));
        ht(w, T), w = w.nextEffect;
      }
    while (w !== null);
    w = null, Pf(), S = a;
  } else e.current = n;
  if (Fr) Fr = !1, pn = e, an = t;
  else for (w = l; w !== null; ) t = w.nextEffect, w.nextEffect = null, w = t;
  if (t = e.firstPendingTime, t === 0 && (Ge = null), t === 1073741823 ? e === ta ? mn++ : (mn = 0, ta = e) : mn = 0, typeof la == "function" && la(n.stateNode, r), se(e), Dr) throw Dr = !1, e = ea, ea = null, e;
  return (S & qa) !== $ || Ne(), null;
}
function Wf() {
  for (; w !== null; ) {
    var e = w.effectTag;
    e & 256 && Lf(w.alternate, w), !(e & 512) || Fr || (Fr = !0, Ku(97, function() {
      return Kt(), null;
    })), w = w.nextEffect;
  }
}
function Kt() {
  if (an !== 90) {
    var e = 97 < an ? 97 : an;
    return an = 90, be(e, Qf);
  }
}
function Qf() {
  if (pn === null) return !1;
  var e = pn;
  if (pn = null, (S & (ge | Te)) !== $) throw Error(h(331));
  var t = S;
  for (S |= Te, e = e.current.firstEffect; e !== null; ) {
    try {
      var n = e;
      if (n.effectTag & 512) switch (n.tag) {
        case 0:
        case 11:
        case 15:
        case 22:
          cs(5, n), fs(5, n);
      }
    } catch (r) {
      if (e === null) throw Error(h(330));
      ht(e, r);
    }
    n = e.nextEffect, e.nextEffect = null, e = n;
  }
  return S = t, Ne(), !0;
}
function co(e, t, n) {
  t = Za(n, t), t = ms(e, t, 1073741823), Xe(e, t), e = Kr(e, 1073741823), e !== null && se(e);
}
function ht(e, t) {
  if (e.tag === 3) co(e, e, t);
  else for (var n = e.return; n !== null; ) {
    if (n.tag === 3) {
      co(n, e, t);
      break;
    } else if (n.tag === 1) {
      var r = n.stateNode;
      if (typeof n.type.getDerivedStateFromError == "function" || typeof r.componentDidCatch == "function" && (Ge === null || !Ge.has(r))) {
        e = Za(t, e), e = hs(n, e, 1073741823), Xe(n, e), n = Kr(n, 1073741823), n !== null && se(n);
        break;
      }
    }
    n = n.return;
  }
}
function Kf(e, t, n) {
  var r = e.pingCache;
  r !== null && r.delete(t), ue === e && ne === n ? B === Wr || B === Ir && Re === 1073741823 && fe() - ei < ys ? st(e, ne) : Mr = !0 : _s(e, n) && (t = e.lastPingedTime, t !== 0 && t < n || (e.lastPingedTime = n, se(e)));
}
function Yf(e, t) {
  var n = e.stateNode;
  n !== null && n.delete(t), t = 0, t === 0 && (t = Se(), t = mt(t, e, null)), e = Kr(e, t), e !== null && se(e);
}
var Ps;
Ps = function(e, t, n) {
  var r = t.expirationTime;
  if (e !== null) {
    var l = t.pendingProps;
    if (e.memoizedProps !== l || ee.current) we = !0;
    else {
      if (r < n) {
        switch (we = !1, t.tag) {
          case 3:
            to(t), ul();
            break;
          case 5:
            if (Yi(t), t.mode & 4 && n !== 1 && l.hidden) return t.expirationTime = t.childExpirationTime = 1, null;
            break;
          case 1:
            te(t.type) && er(t);
            break;
          case 4:
            Wl(t, t.stateNode.containerInfo);
            break;
          case 10:
            r = t.memoizedProps.value, l = t.type._context, U(Er, l._currentValue), l._currentValue = r;
            break;
          case 13:
            if (t.memoizedState !== null)
              return r = t.child.childExpirationTime, r !== 0 && r >= n ? no(e, t, n) : (U(L, L.current & 1), t = De(e, t, n), t !== null ? t.sibling : null);
            U(L, L.current & 1);
            break;
          case 19:
            if (r = t.childExpirationTime >= n, e.effectTag & 64) {
              if (r) return lo(e, t, n);
              t.effectTag |= 64;
            }
            if (l = t.memoizedState, l !== null && (l.rendering = null, l.tail = null), U(L, L.current), !r) return null;
        }
        return De(e, t, n);
      }
      we = !1;
    }
  } else we = !1;
  switch (t.expirationTime = 0, t.tag) {
    case 2:
      if (r = t.type, e !== null && (e.alternate = null, t.alternate = null, t.effectTag |= 2), e = t.pendingProps, l = Ht(t, G.current), zt(t, n), l = Ya(
        null,
        t,
        r,
        e,
        l,
        n
      ), t.effectTag |= 1, typeof l == "object" && l !== null && typeof l.render == "function" && l.$$typeof === void 0) {
        if (t.tag = 1, t.memoizedState = null, t.updateQueue = null, te(r)) {
          var a = !0;
          er(t);
        } else a = !1;
        t.memoizedState = l.state !== null && l.state !== void 0 ? l.state : null, Ha(t);
        var o = r.getDerivedStateFromProps;
        typeof o == "function" && kr(t, r, o, e), l.updater = $r, t.stateNode = l, l._reactInternalFiber = t, $l(t, r, e, n), t = Gl(null, t, r, !0, a, n);
      } else t.tag = 0, oe(null, t, l, n), t = t.child;
      return t;
    case 16:
      e: {
        if (l = t.elementType, e !== null && (e.alternate = null, t.alternate = null, t.effectTag |= 2), e = t.pendingProps, wc(l), l._status !== 1) throw l._result;
        switch (l = l._result, t.type = l, a = t.tag = Jf(l), e = he(l, e), a) {
          case 0:
            t = Xl(null, t, l, e, n);
            break e;
          case 1:
            t = eo(null, t, l, e, n);
            break e;
          case 11:
            t = qi(null, t, l, e, n);
            break e;
          case 14:
            t = bi(null, t, l, he(l.type, e), r, n);
            break e;
        }
        throw Error(h(306, l, ""));
      }
      return t;
    case 0:
      return r = t.type, l = t.pendingProps, l = t.elementType === r ? l : he(r, l), Xl(e, t, r, l, n);
    case 1:
      return r = t.type, l = t.pendingProps, l = t.elementType === r ? l : he(r, l), eo(e, t, r, l, n);
    case 3:
      if (to(t), r = t.updateQueue, e === null || r === null) throw Error(h(282));
      if (r = t.pendingProps, l = t.memoizedState, l = l !== null ? l.element : null, Ba(e, t), Cn(t, r, null, n), r = t.memoizedState.element, r === l) ul(), t = De(e, t, n);
      else {
        if ((l = t.stateNode.hydrate) && (Be = Ft(t.stateNode.containerInfo.firstChild), Me = t, l = dt = !0), l) for (n = $a(t, null, r, n), t.child = n; n; ) n.effectTag = n.effectTag & -3 | 1024, n = n.sibling;
        else oe(e, t, r, n), ul();
        t = t.child;
      }
      return t;
    case 5:
      return Yi(t), e === null && Yl(t), r = t.type, l = t.pendingProps, a = e !== null ? e.memoizedProps : null, o = l.children, Ll(r, l) ? o = null : a !== null && Ll(r, a) && (t.effectTag |= 16), is(e, t), t.mode & 4 && n !== 1 && l.hidden ? (t.expirationTime = t.childExpirationTime = 1, t = null) : (oe(e, t, o, n), t = t.child), t;
    case 6:
      return e === null && Yl(t), null;
    case 13:
      return no(e, t, n);
    case 4:
      return Wl(t, t.stateNode.containerInfo), r = t.pendingProps, e === null ? t.child = Bt(t, null, r, n) : oe(e, t, r, n), t.child;
    case 11:
      return r = t.type, l = t.pendingProps, l = t.elementType === r ? l : he(r, l), qi(e, t, r, l, n);
    case 7:
      return oe(e, t, t.pendingProps, n), t.child;
    case 8:
      return oe(
        e,
        t,
        t.pendingProps.children,
        n
      ), t.child;
    case 12:
      return oe(e, t, t.pendingProps.children, n), t.child;
    case 10:
      e: {
        r = t.type._context, l = t.pendingProps, o = t.memoizedProps, a = l.value;
        var i = t.type._context;
        if (U(Er, i._currentValue), i._currentValue = a, o !== null) if (i = o.value, a = gt(i, a) ? 0 : (typeof r._calculateChangedBits == "function" ? r._calculateChangedBits(i, a) : 1073741823) | 0, a === 0) {
          if (o.children === l.children && !ee.current) {
            t = De(e, t, n);
            break e;
          }
        } else for (i = t.child, i !== null && (i.return = t); i !== null; ) {
          var s = i.dependencies;
          if (s !== null) {
            o = i.child;
            for (var d = s.firstContext; d !== null; ) {
              if (d.context === r && d.observedBits & a) {
                i.tag === 1 && (d = Ye(n, null), d.tag = 2, Xe(i, d)), i.expirationTime < n && (i.expirationTime = n), d = i.alternate, d !== null && d.expirationTime < n && (d.expirationTime = n), Xu(i.return, n), s.expirationTime < n && (s.expirationTime = n);
                break;
              }
              d = d.next;
            }
          } else o = i.tag === 10 && i.type === t.type ? null : i.child;
          if (o !== null) o.return = i;
          else for (o = i; o !== null; ) {
            if (o === t) {
              o = null;
              break;
            }
            if (i = o.sibling, i !== null) {
              i.return = o.return, o = i;
              break;
            }
            o = o.return;
          }
          i = o;
        }
        oe(e, t, l.children, n), t = t.child;
      }
      return t;
    case 9:
      return l = t.type, a = t.pendingProps, r = a.children, zt(t, n), l = pe(l, a.unstable_observedBits), r = r(l), t.effectTag |= 1, oe(e, t, r, n), t.child;
    case 14:
      return l = t.type, a = he(l, t.pendingProps), a = he(l.type, a), bi(e, t, l, a, r, n);
    case 15:
      return as(e, t, t.type, t.pendingProps, r, n);
    case 17:
      return r = t.type, l = t.pendingProps, l = t.elementType === r ? l : he(r, l), e !== null && (e.alternate = null, t.alternate = null, t.effectTag |= 2), t.tag = 1, te(r) ? (e = !0, er(t)) : e = !1, zt(t, n), Ju(t, r, l), $l(t, r, l, n), Gl(
        null,
        t,
        r,
        !0,
        e,
        n
      );
    case 19:
      return lo(e, t, n);
  }
  throw Error(h(156, t.tag));
};
var la = null, aa = null;
function Xf(e) {
  if (typeof __REACT_DEVTOOLS_GLOBAL_HOOK__ > "u") return !1;
  var t = __REACT_DEVTOOLS_GLOBAL_HOOK__;
  if (t.isDisabled || !t.supportsFiber) return !0;
  try {
    var n = t.inject(e);
    la = function(r) {
      try {
        t.onCommitFiberRoot(n, r, void 0, (r.current.effectTag & 64) === 64);
      } catch {
      }
    }, aa = function(r) {
      try {
        t.onCommitFiberUnmount(n, r);
      } catch {
      }
    };
  } catch {
  }
  return !0;
}
function Gf(e, t, n, r) {
  this.tag = e, this.key = n, this.sibling = this.child = this.return = this.stateNode = this.type = this.elementType = null, this.index = 0, this.ref = null, this.pendingProps = t, this.dependencies = this.memoizedState = this.updateQueue = this.memoizedProps = null, this.mode = r, this.effectTag = 0, this.lastEffect = this.firstEffect = this.nextEffect = null, this.childExpirationTime = this.expirationTime = 0, this.alternate = null;
}
function ke(e, t, n, r) {
  return new Gf(e, t, n, r);
}
function ti(e) {
  return e = e.prototype, !(!e || !e.isReactComponent);
}
function Jf(e) {
  if (typeof e == "function") return ti(e) ? 1 : 0;
  if (e != null) {
    if (e = e.$$typeof, e === wa) return 11;
    if (e === ka) return 14;
  }
  return 2;
}
function Et(e, t) {
  var n = e.alternate;
  return n === null ? (n = ke(e.tag, t, e.key, e.mode), n.elementType = e.elementType, n.type = e.type, n.stateNode = e.stateNode, n.alternate = e, e.alternate = n) : (n.pendingProps = t, n.effectTag = 0, n.nextEffect = null, n.firstEffect = null, n.lastEffect = null), n.childExpirationTime = e.childExpirationTime, n.expirationTime = e.expirationTime, n.child = e.child, n.memoizedProps = e.memoizedProps, n.memoizedState = e.memoizedState, n.updateQueue = e.updateQueue, t = e.dependencies, n.dependencies = t === null ? null : {
    expirationTime: t.expirationTime,
    firstContext: t.firstContext,
    responders: t.responders
  }, n.sibling = e.sibling, n.index = e.index, n.ref = e.ref, n;
}
function ir(e, t, n, r, l, a) {
  var o = 2;
  if (r = e, typeof e == "function") ti(e) && (o = 1);
  else if (typeof e == "string") o = 5;
  else e: switch (e) {
    case at:
      return $e(n.children, l, a, t);
    case Cc:
      o = 8, l |= 7;
      break;
    case Ko:
      o = 8, l |= 1;
      break;
    case Yn:
      return e = ke(12, n, t, l | 8), e.elementType = Yn, e.type = Yn, e.expirationTime = a, e;
    case Xn:
      return e = ke(13, n, t, l), e.type = Xn, e.elementType = Xn, e.expirationTime = a, e;
    case wl:
      return e = ke(19, n, t, l), e.elementType = wl, e.expirationTime = a, e;
    default:
      if (typeof e == "object" && e !== null) switch (e.$$typeof) {
        case Yo:
          o = 10;
          break e;
        case Xo:
          o = 9;
          break e;
        case wa:
          o = 11;
          break e;
        case ka:
          o = 14;
          break e;
        case Go:
          o = 16, r = null;
          break e;
        case Jo:
          o = 22;
          break e;
      }
      throw Error(h(130, e == null ? e : typeof e, ""));
  }
  return t = ke(o, n, t, l), t.elementType = e, t.type = r, t.expirationTime = a, t;
}
function $e(e, t, n, r) {
  return e = ke(7, e, r, t), e.expirationTime = n, e;
}
function dl(e, t, n) {
  return e = ke(6, e, null, t), e.expirationTime = n, e;
}
function pl(e, t, n) {
  return t = ke(4, e.children !== null ? e.children : [], e.key, t), t.expirationTime = n, t.stateNode = { containerInfo: e.containerInfo, pendingChildren: null, implementation: e.implementation }, t;
}
function Zf(e, t, n) {
  this.tag = t, this.current = null, this.containerInfo = e, this.pingCache = this.pendingChildren = null, this.finishedExpirationTime = 0, this.finishedWork = null, this.timeoutHandle = -1, this.pendingContext = this.context = null, this.hydrate = n, this.callbackNode = null, this.callbackPriority = 90, this.lastExpiredTime = this.lastPingedTime = this.nextKnownPendingLevel = this.lastSuspendedTime = this.firstSuspendedTime = this.firstPendingTime = 0;
}
function _s(e, t) {
  var n = e.firstSuspendedTime;
  return e = e.lastSuspendedTime, n !== 0 && n >= t && e <= t;
}
function ct(e, t) {
  var n = e.firstSuspendedTime, r = e.lastSuspendedTime;
  n < t && (e.firstSuspendedTime = t), (r > t || n === 0) && (e.lastSuspendedTime = t), t <= e.lastPingedTime && (e.lastPingedTime = 0), t <= e.lastExpiredTime && (e.lastExpiredTime = 0);
}
function Os(e, t) {
  t > e.firstPendingTime && (e.firstPendingTime = t);
  var n = e.firstSuspendedTime;
  n !== 0 && (t >= n ? e.firstSuspendedTime = e.lastSuspendedTime = e.nextKnownPendingLevel = 0 : t >= e.lastSuspendedTime && (e.lastSuspendedTime = t + 1), t > e.nextKnownPendingLevel && (e.nextKnownPendingLevel = t));
}
function ia(e, t) {
  var n = e.lastExpiredTime;
  (n === 0 || n > t) && (e.lastExpiredTime = t);
}
function zr(e, t, n, r) {
  var l = t.current, a = Se(), o = dn.suspense;
  a = mt(a, l, o);
  e: if (n) {
    n = n._reactInternalFiber;
    t: {
      if (Ct(n) !== n || n.tag !== 1) throw Error(h(170));
      var i = n;
      do {
        switch (i.tag) {
          case 3:
            i = i.stateNode.context;
            break t;
          case 1:
            if (te(i.type)) {
              i = i.stateNode.__reactInternalMemoizedMergedChildContext;
              break t;
            }
        }
        i = i.return;
      } while (i !== null);
      throw Error(h(171));
    }
    if (n.tag === 1) {
      var s = n.type;
      if (te(s)) {
        n = Uu(n, s, i);
        break e;
      }
    }
    n = i;
  } else n = qe;
  return t.context === null ? t.context = n : t.pendingContext = n, t = Ye(a, o), t.payload = { element: e }, r = r === void 0 ? null : r, r !== null && (t.callback = r), Xe(l, t), Je(l, a), a;
}
function ml(e) {
  if (e = e.current, !e.child) return null;
  switch (e.child.tag) {
    case 5:
      return e.child.stateNode;
    default:
      return e.child.stateNode;
  }
}
function fo(e, t) {
  e = e.memoizedState, e !== null && e.dehydrated !== null && e.retryTime < t && (e.retryTime = t);
}
function ni(e, t) {
  fo(e, t), (e = e.alternate) && fo(e, t);
}
function ri(e, t, n) {
  n = n != null && n.hydrate === !0;
  var r = new Zf(e, t, n), l = ke(3, null, null, t === 2 ? 7 : t === 1 ? 3 : 0);
  r.current = l, l.stateNode = r, Ha(l), e[Pn] = r.current, n && t !== 0 && Pc(e, e.nodeType === 9 ? e : e.ownerDocument), this._internalRoot = r;
}
ri.prototype.render = function(e) {
  zr(e, this._internalRoot, null, null);
};
ri.prototype.unmount = function() {
  var e = this._internalRoot, t = e.containerInfo;
  zr(null, e, null, function() {
    t[Pn] = null;
  });
};
function Dn(e) {
  return !(!e || e.nodeType !== 1 && e.nodeType !== 9 && e.nodeType !== 11 && (e.nodeType !== 8 || e.nodeValue !== " react-mount-point-unstable "));
}
function qf(e, t) {
  if (t || (t = e ? e.nodeType === 9 ? e.documentElement : e.firstChild : null, t = !(!t || t.nodeType !== 1 || !t.hasAttribute("data-reactroot"))), !t) for (var n; n = e.lastChild; ) e.removeChild(n);
  return new ri(e, 0, t ? { hydrate: !0 } : void 0);
}
function Xr(e, t, n, r, l) {
  var a = n._reactRootContainer;
  if (a) {
    var o = a._internalRoot;
    if (typeof l == "function") {
      var i = l;
      l = function() {
        var d = ml(o);
        i.call(d);
      };
    }
    zr(t, o, e, l);
  } else {
    if (a = n._reactRootContainer = qf(n, r), o = a._internalRoot, typeof l == "function") {
      var s = l;
      l = function() {
        var d = ml(o);
        s.call(d);
      };
    }
    ws(function() {
      zr(t, o, e, l);
    });
  }
  return ml(o);
}
function bf(e, t, n) {
  var r = 3 < arguments.length && arguments[3] !== void 0 ? arguments[3] : null;
  return { $$typeof: Tt, key: r == null ? null : "" + r, children: e, containerInfo: t, implementation: n };
}
hu = function(e) {
  if (e.tag === 13) {
    var t = nr(Se(), 150, 100);
    Je(e, t), ni(e, t);
  }
};
Pa = function(e) {
  e.tag === 13 && (Je(e, 3), ni(e, 3));
};
vu = function(e) {
  if (e.tag === 13) {
    var t = Se();
    t = mt(t, e, null), Je(e, t), ni(e, t);
  }
};
Cl = function(e, t, n) {
  switch (t) {
    case "input":
      if (xl(e, n), t = n.name, n.type === "radio" && t != null) {
        for (n = e; n.parentNode; ) n = n.parentNode;
        for (n = n.querySelectorAll("input[name=" + JSON.stringify("" + t) + '][type="radio"]'), t = 0; t < n.length; t++) {
          var r = n[t];
          if (r !== e && r.form === e.form) {
            var l = Fa(r);
            if (!l) throw Error(h(90));
            qo(r), xl(r, l);
          }
        }
      }
      break;
    case "textarea":
      eu(e, n);
      break;
    case "select":
      t = n.value, t != null && Dt(e, !!n.multiple, t, !1);
  }
};
ha = Cs;
$o = function(e, t, n, r, l) {
  var a = S;
  S |= 4;
  try {
    return be(98, e.bind(null, t, n, r, l));
  } finally {
    S = a, S === $ && Ne();
  }
};
va = function() {
  (S & (1 | ge | Te)) === $ && (Vf(), Kt());
};
Wo = function(e, t) {
  var n = S;
  S |= 2;
  try {
    return e(t);
  } finally {
    S = n, S === $ && Ne();
  }
};
function Is(e, t) {
  var n = 2 < arguments.length && arguments[2] !== void 0 ? arguments[2] : null;
  if (!Dn(t)) throw Error(h(200));
  return bf(e, t, null, n);
}
var ed = { Events: [On, vt, Fa, Vo, El, Vt, function(e) {
  Ta(e, Vc);
}, Ho, Bo, Ar, Ur, Kt, { current: !1 }] };
(function(e) {
  var t = e.findFiberByHostInstance;
  return Xf(Z({}, e, { overrideHookState: null, overrideProps: null, setSuspenseHandler: null, scheduleUpdate: null, currentDispatcherRef: ve.ReactCurrentDispatcher, findHostInstanceByFiber: function(n) {
    return n = cu(n), n === null ? null : n.stateNode;
  }, findFiberByHostInstance: function(n) {
    return t ? t(n) : null;
  }, findHostInstancesForRefresh: null, scheduleRefresh: null, scheduleRoot: null, setRefreshHandler: null, getCurrentFiber: null }));
})({
  findFiberByHostInstance: _n,
  bundleType: 0,
  version: "16.14.0",
  rendererPackageName: "react-dom"
});
me.__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED = ed;
me.createPortal = Is;
me.findDOMNode = function(e) {
  if (e == null) return null;
  if (e.nodeType === 1) return e;
  var t = e._reactInternalFiber;
  if (t === void 0)
    throw typeof e.render == "function" ? Error(h(188)) : Error(h(268, Object.keys(e)));
  return e = cu(t), e = e === null ? null : e.stateNode, e;
};
me.flushSync = function(e, t) {
  if ((S & (ge | Te)) !== $) throw Error(h(187));
  var n = S;
  S |= 1;
  try {
    return be(99, e.bind(null, t));
  } finally {
    S = n, Ne();
  }
};
me.hydrate = function(e, t, n) {
  if (!Dn(t)) throw Error(h(200));
  return Xr(null, e, t, !0, n);
};
me.render = function(e, t, n) {
  if (!Dn(t)) throw Error(h(200));
  return Xr(null, e, t, !1, n);
};
me.unmountComponentAtNode = function(e) {
  if (!Dn(e)) throw Error(h(40));
  return e._reactRootContainer ? (ws(function() {
    Xr(null, null, e, !1, function() {
      e._reactRootContainer = null, e[Pn] = null;
    });
  }), !0) : !1;
};
me.unstable_batchedUpdates = Cs;
me.unstable_createPortal = function(e, t) {
  return Is(e, t, 2 < arguments.length && arguments[2] !== void 0 ? arguments[2] : null);
};
me.unstable_renderSubtreeIntoContainer = function(e, t, n, r) {
  if (!Dn(n)) throw Error(h(200));
  if (e == null || e._reactInternalFiber === void 0) throw Error(h(38));
  return Xr(e, t, n, !1, r);
};
me.version = "16.14.0";
function Rs() {
  if (!(typeof __REACT_DEVTOOLS_GLOBAL_HOOK__ > "u" || typeof __REACT_DEVTOOLS_GLOBAL_HOOK__.checkDCE != "function"))
    try {
      __REACT_DEVTOOLS_GLOBAL_HOOK__.checkDCE(Rs);
    } catch (e) {
      console.error(e);
    }
}
Rs(), Fo.exports = me;
var td = Fo.exports;
const Ms = /* @__PURE__ */ wo(td);
var or = function() {
};
function li(e, t) {
  e.prototype = Object.create(t.prototype), e.prototype.constructor = e, oa(e, t);
}
function oa(e, t) {
  return oa = Object.setPrototypeOf ? Object.setPrototypeOf.bind() : function(r, l) {
    return r.__proto__ = l, r;
  }, oa(e, t);
}
function kt(e) {
  var t = "d-and-d-statbox";
  e.classes && (t += " " + e.classes);
  var n = "";
  if (e.value && !isNaN(Number(e.value))) {
    var r = Math.floor((Number(e.value) - 10) / 2);
    r > 0 ? n = "+" + r : n = r.toString();
  }
  return u.createElement("div", null, u.createElement("div", {
    className: t
  }, u.createElement("label", null, e.label), u.createElement("div", {
    className: "d-and-d-statbox-modifier"
  }, n)), u.createElement("div", {
    className: "d-and-d-statbox-value"
  }, u.createElement("input", {
    type: "text",
    value: e.value ? e.value : "",
    onChange: function(a) {
      return e.onChange(e.name, a.target.value);
    }
  })));
}
function ur(e) {
  var t = "d-and-d-statrow";
  return e.classes && (t += " " + e.classes), u.createElement("div", {
    className: t
  }, u.createElement("div", {
    className: "d-and-d-statrow-value"
  }, u.createElement("input", {
    type: "text",
    value: e.value ? e.value : "",
    onChange: function(r) {
      return e.onChange(e.name, r.target.value);
    }
  })), u.createElement("div", {
    className: "d-and-d-statrow-label"
  }, u.createElement("label", null, e.label)));
}
function D(e) {
  var t = "d-and-d-skill";
  return e.classes && (t += " " + e.classes), u.createElement("div", {
    className: t
  }, u.createElement("div", {
    className: e.checked ? "d-and-d-skill-circle active" : "d-and-d-skill-circle",
    onClick: function() {
      return e.onChange(e.name + "Checked", !e.checked);
    }
  }), u.createElement("input", {
    type: "text",
    value: e.value ? e.value : "",
    onChange: function(r) {
      return e.onChange(e.name, r.target.value);
    }
  }), u.createElement("label", null, e.label), e.hint ? u.createElement("span", {
    className: "d-and-d-skill-hint"
  }, e.hint) : null);
}
function jt(e) {
  var t = "d-and-d-statbox type2";
  return e.classes && (t += " " + e.classes), u.createElement("div", null, u.createElement("div", {
    className: t
  }, u.createElement("div", {
    className: "d-and-d-statbox-modifier"
  }, u.createElement("input", {
    type: "text",
    value: e.value ? e.value : "",
    onChange: function(r) {
      return e.onChange(e.name, r.target.value);
    }
  })), e.labelTop != null ? u.createElement("div", null, u.createElement("label", {
    className: "label-top"
  }, e.labelTop)) : null, e.label != null ? u.createElement("div", null, u.createElement("label", null, e.label)) : null));
}
function po(e) {
  var t = "d-and-d-deathsave";
  return e.classes && (t += " " + e.classes), u.createElement("div", {
    className: t
  }, u.createElement("label", null, e.label), u.createElement("div", {
    style: {
      display: "inline-block"
    }
  }, u.createElement("div", {
    className: e.value && e.value >= 1 ? "d-and-d-skill-circle active" : "d-and-d-skill-circle",
    onClick: function() {
      return e.onChange(e.name, e.value === 1 ? null : 1);
    }
  }), "=", u.createElement("div", {
    className: e.value && e.value >= 2 ? "d-and-d-skill-circle active" : "d-and-d-skill-circle",
    onClick: function() {
      return e.onChange(e.name, e.value === 2 ? null : 2);
    }
  }), "=", u.createElement("div", {
    className: e.value && e.value >= 3 ? "d-and-d-skill-circle active" : "d-and-d-skill-circle",
    onClick: function() {
      return e.onChange(e.name, e.value === 3 ? null : 3);
    }
  })));
}
function nd(e) {
  function t(l, a, o) {
    var i = n().slice();
    i[l][a] = o, e.onChange(e.name, i);
  }
  function n() {
    var l = e.value;
    for (l || (l = []); l.length < e.rows; )
      l.push({});
    return l;
  }
  var r = "d-and-d-table";
  return e.classes && (r += " " + e.classes), u.createElement("table", {
    className: r
  }, u.createElement("thead", null, u.createElement("tr", null, u.createElement("th", null, "Name"), u.createElement("th", {
    style: {
      width: "70px"
    }
  }, "Atk Bonus"), u.createElement("th", null, "Damage/Type"))), u.createElement("tbody", null, n().map(function(l, a) {
    return u.createElement("tr", {
      key: "d-and-d-table-row-" + e.name + a
    }, u.createElement("td", null, u.createElement("input", {
      type: "text",
      value: l.name ? l.name : "",
      onChange: function(i) {
        return t(a, "name", i.target.value);
      }
    })), u.createElement("td", null, u.createElement("input", {
      type: "text",
      value: l.bonus ? l.bonus : "",
      onChange: function(i) {
        return t(a, "bonus", i.target.value);
      }
    })), u.createElement("td", null, u.createElement("input", {
      type: "text",
      value: l.damage ? l.damage : "",
      onChange: function(i) {
        return t(a, "damage", i.target.value);
      }
    })));
  })));
}
function nn(e) {
  var t = "d-and-d-currency";
  return e.classes && (t += " " + e.classes), u.createElement("div", {
    className: t
  }, u.createElement("div", {
    className: "d-and-d-currency-label"
  }, u.createElement("label", null, e.label)), u.createElement("div", {
    className: "d-and-d-currency-value"
  }, u.createElement("input", {
    type: "text",
    value: e.value ? e.value : "",
    onChange: function(r) {
      return e.onChange(e.name, r.target.value);
    }
  })));
}
var mo = {
  character: {}
}, rd = /* @__PURE__ */ function(e) {
  li(t, e);
  function t(r) {
    var l;
    return l = e.call(this, r) || this, r.defaultCharacter && (mo.character = r.defaultCharacter), l.state = mo, l;
  }
  var n = t.prototype;
  return n.updateCharacter = function(l, a) {
    var o = this.getCharacter(), i = {};
    Object.assign(i, o), i[l] = a, this.props.character || this.setState({
      character: i
    }), typeof this.props.onCharacterChanged == "function" && this.props.onCharacterChanged(i, l, a);
  }, n.getCharacter = function() {
    var l = this.state.character;
    return this.props.character && (l = this.props.character), l;
  }, n.render = function() {
    var l = this, a = this.getCharacter();
    return u.createElement("div", {
      className: "d-and-d-character-sheet container-xl mt-5 mb-5"
    }, u.createElement("div", null, u.createElement("div", {
      className: "row mb-4"
    }, u.createElement("div", {
      className: "col-md-3 pr-2 pl-2"
    }, u.createElement("div", {
      className: "d-and-d-page-title"
    }, "D&D"), u.createElement("div", {
      className: "d-and-d-attribute-collection char-name pr-3 pl-3"
    }, u.createElement("input", {
      type: "text",
      value: a.name ? a.name : "",
      onChange: function(i) {
        return l.updateCharacter("name", i.target.value);
      }
    })), u.createElement("label", {
      style: {
        width: "100%",
        textAlign: "right",
        textTransform: "uppercase",
        fontSize: "11px"
      }
    }, "Character Name")), u.createElement("div", {
      className: "col-md-9 pr-2 pl-2"
    }, u.createElement("div", {
      className: "d-and-d-attribute-collection pr-3 pl-3"
    }, u.createElement("div", {
      className: "row pl-3 pr-3"
    }, u.createElement("div", {
      className: "col-md-3 col-6 pl-0 pr-0"
    }, u.createElement("input", {
      type: "text",
      value: a.classLevel ? a.classLevel : "",
      onChange: function(i) {
        return l.updateCharacter("classLevel", i.target.value);
      }
    }), u.createElement("label", null, "Class & Level")), u.createElement("div", {
      className: "col-md-3 col-6 pl-0 pr-0"
    }, u.createElement("input", {
      type: "text",
      value: a.background ? a.background : "",
      onChange: function(i) {
        return l.updateCharacter("background", i.target.value);
      }
    }), u.createElement("label", null, "Background")), u.createElement("div", {
      className: "col-md-3 col-6 pl-0 pr-0"
    }, u.createElement("input", {
      type: "text",
      value: a.playerName ? a.playerName : "",
      onChange: function(i) {
        return l.updateCharacter("playerName", i.target.value);
      }
    }), u.createElement("label", null, "Player Name")), u.createElement("div", {
      className: "col-md-3 col-6 pl-0 pr-0"
    }, u.createElement("input", {
      type: "text",
      value: a.faction ? a.faction : "",
      onChange: function(i) {
        return l.updateCharacter("faction", i.target.value);
      }
    }), u.createElement("label", null, "Faction"))), u.createElement("div", {
      className: "row pl-3 pr-3"
    }, u.createElement("div", {
      className: "col-md-3 col-6 pl-0 pr-0"
    }, u.createElement("input", {
      type: "text",
      value: a.race ? a.race : "",
      onChange: function(i) {
        return l.updateCharacter("race", i.target.value);
      }
    }), u.createElement("label", null, "Race")), u.createElement("div", {
      className: "col-md-3 col-6 pl-0 pr-0"
    }, u.createElement("input", {
      type: "text",
      value: a.alignment ? a.alignment : "",
      onChange: function(i) {
        return l.updateCharacter("alignment", i.target.value);
      }
    }), u.createElement("label", null, "Alignment")), u.createElement("div", {
      className: "col-md-3 col-6 pl-0 pr-0"
    }, u.createElement("input", {
      type: "text",
      value: a.xp ? a.xp : "",
      onChange: function(i) {
        return l.updateCharacter("xp", i.target.value);
      }
    }), u.createElement("label", null, "Experience Points")), u.createElement("div", {
      className: "col-md-3 col-6 pl-0 pr-0"
    }, u.createElement("input", {
      type: "text",
      value: a.dciNo ? a.dciNo : "",
      onChange: function(i) {
        return l.updateCharacter("dciNo", i.target.value);
      }
    }), u.createElement("label", null, "DCI Number")))))), u.createElement("div", {
      className: "row"
    }, u.createElement("div", {
      className: "col-md-4"
    }, u.createElement("div", {
      className: "row"
    }, u.createElement("div", {
      className: "col-4 pr-1"
    }, u.createElement("div", {
      className: "d-and-d-box gray"
    }, u.createElement(kt, {
      label: "Strength",
      name: "str",
      value: a.str,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }), u.createElement(kt, {
      label: "Dexterity",
      name: "dex",
      value: a.dex,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }), u.createElement(kt, {
      label: "Constitution",
      name: "con",
      value: a.con,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }), u.createElement(kt, {
      label: "Intelligence",
      name: "int",
      value: a.int,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }), u.createElement(kt, {
      label: "Wisdom",
      name: "wis",
      value: a.wis,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }), u.createElement(kt, {
      label: "Charisma",
      name: "cha",
      value: a.cha,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }))), u.createElement("div", {
      className: "col-8"
    }, u.createElement(ur, {
      label: "Inspiration",
      name: "inspiration",
      value: a.inspiration,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }), u.createElement(ur, {
      classes: "rounded",
      label: "Proficiency Bonus",
      name: "proficiencyBonus",
      value: a.proficiencyBonus,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }), u.createElement("div", {
      className: "d-and-d-box"
    }, u.createElement("div", {
      style: {
        textAlign: "left"
      }
    }, u.createElement(D, {
      label: "Strength",
      name: "strSave",
      value: a.strSave,
      checked: a.strSaveChecked,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }), u.createElement(D, {
      label: "Dexterity",
      name: "dexSave",
      value: a.dexSave,
      checked: a.dexSaveChecked,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }), u.createElement(D, {
      label: "Constitution",
      name: "conSave",
      value: a.conSave,
      checked: a.conSaveChecked,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }), u.createElement(D, {
      label: "Intelligence",
      name: "intSave",
      value: a.intSave,
      checked: a.intSaveChecked,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }), u.createElement(D, {
      label: "Wisdom",
      name: "wisSave",
      value: a.wisSave,
      checked: a.wisSaveChecked,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }), u.createElement(D, {
      label: "Charisma",
      name: "chaSave",
      value: a.chaSave,
      checked: a.chaSaveChecked,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    })), u.createElement("label", {
      className: "d-and-d-title",
      style: {
        marginTop: "10px"
      }
    }, "Saving Throws")), u.createElement("div", {
      className: "d-and-d-box"
    }, u.createElement("div", {
      style: {
        textAlign: "left"
      }
    }, u.createElement(D, {
      label: "Acrobatics",
      hint: "(Dex)",
      name: "skillAcrobatics",
      value: a.skillAcrobatics,
      checked: a.skillAcrobaticsChecked,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }), u.createElement(D, {
      label: "Animal Handling",
      hint: "(Wis)",
      name: "skillAnimalHandling",
      value: a.skillAnimalHandling,
      checked: a.skillAnimalHandlingChecked,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }), u.createElement(D, {
      label: "Arcana",
      hint: "(Int)",
      name: "skillArcana",
      value: a.skillArcana,
      checked: a.skillArcanaChecked,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }), u.createElement(D, {
      label: "Athletics",
      hint: "(Str)",
      name: "skillAthletics",
      value: a.skillAthletics,
      checked: a.skillAthleticsChecked,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }), u.createElement(D, {
      label: "Deception",
      hint: "(Cha)",
      name: "skillDeception",
      value: a.skillDeception,
      checked: a.skillDeceptionChecked,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }), u.createElement(D, {
      label: "History",
      hint: "(Int)",
      name: "skillHistory",
      value: a.skillHistory,
      checked: a.skillHistoryChecked,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }), u.createElement(D, {
      label: "Insight",
      hint: "(Wis)",
      name: "skillInsight",
      value: a.skillInsight,
      checked: a.skillInsightChecked,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }), u.createElement(D, {
      label: "Intimidation",
      hint: "(Cha)",
      name: "skillIntimidation",
      value: a.skillIntimidation,
      checked: a.skillIntimidationChecked,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }), u.createElement(D, {
      label: "Investigation",
      hint: "(Int)",
      name: "skillInvestigation",
      value: a.skillInvestigation,
      checked: a.skillInvestigationChecked,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }), u.createElement(D, {
      label: "Medicine",
      hint: "(Wis)",
      name: "skillMedicine",
      value: a.skillMedicine,
      checked: a.skillMedicineChecked,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }), u.createElement(D, {
      label: "Nature",
      hint: "(Int)",
      name: "skillNature",
      value: a.skillNature,
      checked: a.skillNatureChecked,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }), u.createElement(D, {
      label: "Perception",
      hint: "(Wis)",
      name: "skillPerception",
      value: a.skillPerception,
      checked: a.skillPerceptionChecked,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }), u.createElement(D, {
      label: "Performance",
      hint: "(Cha)",
      name: "skillPerformance",
      value: a.skillPerformance,
      checked: a.skillPerformanceChecked,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }), u.createElement(D, {
      label: "Persuasion",
      hint: "(Cha)",
      name: "skillPersuasion",
      value: a.skillPersuasion,
      checked: a.skillPersuasionChecked,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }), u.createElement(D, {
      label: "Religion",
      hint: "(Int)",
      name: "skillReligion",
      value: a.skillReligion,
      checked: a.skillReligionChecked,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }), u.createElement(D, {
      label: "Sleight of Hand",
      hint: "(Dex)",
      name: "skillSlightOfHand",
      value: a.skillSlightOfHand,
      checked: a.skillSlightOfHandChecked,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }), u.createElement(D, {
      label: "Stealth",
      hint: "(Dex)",
      name: "skillStealth",
      value: a.skillStealth,
      checked: a.skillStealthChecked,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }), u.createElement(D, {
      label: "Survival",
      hint: "(Wis)",
      name: "skillSurvival",
      value: a.skillSurvival,
      checked: a.skillSurvivalChecked,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    })), u.createElement("label", {
      className: "d-and-d-title",
      style: {
        marginTop: "10px"
      }
    }, "Skills")))), u.createElement("div", {
      className: "mt-2"
    }, u.createElement(ur, {
      classes: "rounded rounded-sides",
      label: "Passive Wisdom (Perception)",
      name: "passivePerception",
      value: a.passivePerception,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    })), u.createElement("div", {
      className: "d-and-d-box mt-4"
    }, u.createElement("textarea", {
      value: a.otherProficiencies ? a.otherProficiencies : "",
      onChange: function(i) {
        return l.updateCharacter("otherProficiencies", i.target.value);
      },
      rows: 12
    }), u.createElement("label", {
      className: "d-and-d-title",
      style: {
        marginTop: "10px"
      }
    }, "Other Proficiencies & Languages"))), u.createElement("div", {
      className: "col-md-4"
    }, u.createElement("div", {
      className: "d-and-d-box gray"
    }, u.createElement("div", {
      className: "row"
    }, u.createElement("div", {
      className: "col-4 pr-2"
    }, u.createElement(jt, {
      classes: "shield",
      labelTop: "Armour",
      label: "Class",
      name: "ac",
      value: a.ac,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    })), u.createElement("div", {
      className: "col-4 pr-2 pl-2"
    }, u.createElement(jt, {
      label: "Initiative",
      name: "init",
      value: a.init,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    })), u.createElement("div", {
      className: "col-4 pl-2"
    }, u.createElement(jt, {
      label: "Speed",
      name: "speed",
      value: a.speed,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }))), u.createElement("div", {
      className: "d-and-d-box white",
      style: {
        borderRadius: "8px 8px 0 0",
        marginBottom: "5px",
        paddingBottom: "5px"
      }
    }, u.createElement("div", {
      className: "d-and-d-gray-text"
    }, u.createElement("label", {
      style: {
        width: "95px"
      }
    }, "Hit Point Maximum"), u.createElement("input", {
      type: "text",
      style: {
        width: "calc(100% - 95px)"
      },
      className: "d-and-d-linput",
      value: a.maxHp ? a.maxHp : "",
      onChange: function(i) {
        return l.updateCharacter("maxHp", i.target.value);
      }
    })), u.createElement("input", {
      type: "text",
      className: "d-and-d-cinput",
      value: a.hp ? a.hp : "",
      onChange: function(i) {
        return l.updateCharacter("hp", i.target.value);
      }
    }), u.createElement("label", {
      className: "d-and-d-title",
      style: {
        marginTop: "5px"
      }
    }, "Current Hit Points")), u.createElement("div", {
      className: "d-and-d-box white mb-2",
      style: {
        borderRadius: "0 0 8px 8px",
        paddingBottom: "5px"
      }
    }, u.createElement("input", {
      type: "text",
      className: "d-and-d-cinput",
      value: a.tempHp ? a.tempHp : "",
      onChange: function(i) {
        return l.updateCharacter("tempHp", i.target.value);
      }
    }), u.createElement("label", {
      className: "d-and-d-title",
      style: {
        marginTop: "5px"
      }
    }, "Temporary Hit Points")), u.createElement("div", {
      className: "row mt-1"
    }, u.createElement("div", {
      className: "col-6 pr-1"
    }, u.createElement("div", {
      className: "d-and-d-box white mb-0",
      style: {
        paddingBottom: "5px"
      }
    }, u.createElement("div", {
      className: "d-and-d-gray-text"
    }, u.createElement("label", {
      style: {
        width: "25px"
      }
    }, "Total"), u.createElement("input", {
      type: "text",
      style: {
        width: "calc(100% - 25px)"
      },
      className: "d-and-d-linput",
      value: a.hitDiceMax ? a.hitDiceMax : "",
      onChange: function(i) {
        return l.updateCharacter("hitDiceMax", i.target.value);
      }
    })), u.createElement("input", {
      type: "text",
      className: "d-and-d-cinput",
      value: a.hitDice ? a.hitDice : "",
      onChange: function(i) {
        return l.updateCharacter("hitDice", i.target.value);
      }
    }), u.createElement("label", {
      className: "d-and-d-title",
      style: {
        marginTop: "5px"
      }
    }, "Hit Dice"))), u.createElement("div", {
      className: "col-6 pl-1"
    }, u.createElement("div", {
      className: "d-and-d-box white mb-0",
      style: {
        paddingBottom: "5px"
      }
    }, u.createElement(po, {
      classes: "d-and-d-save-success",
      label: "Successes",
      name: "deathsaveSuccesses",
      value: a.deathsaveSuccesses,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }), u.createElement(po, {
      classes: "d-and-d-save-failure",
      label: "Failures",
      name: "deathsaveFailures",
      value: a.deathsaveFailures,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }), u.createElement("label", {
      className: "d-and-d-title",
      style: {
        marginTop: "6px"
      }
    }, "Death Saves"))))), u.createElement("div", {
      className: "d-and-d-box mt-3"
    }, u.createElement(nd, {
      rows: 3,
      name: "attacks",
      value: a.attacks,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }), u.createElement("textarea", {
      value: a.attacksText ? a.attacksText : "",
      onChange: function(i) {
        return l.updateCharacter("attacksText", i.target.value);
      },
      rows: 6
    }), u.createElement("label", {
      className: "d-and-d-title",
      style: {
        marginTop: "10px"
      }
    }, "Attacks & Spellcasting")), u.createElement("div", {
      className: "d-and-d-box mt-4"
    }, u.createElement("div", {
      className: "row"
    }, u.createElement("div", {
      className: "",
      style: {
        width: "100px"
      }
    }, u.createElement(nn, {
      label: "CP",
      name: "cp",
      value: a.cp,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }), u.createElement(nn, {
      label: "SP",
      name: "sp",
      value: a.sp,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }), u.createElement(nn, {
      label: "EP",
      name: "ep",
      value: a.ep,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }), u.createElement(nn, {
      label: "GP",
      name: "gp",
      value: a.gp,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }), u.createElement(nn, {
      label: "PP",
      name: "pp",
      value: a.pp,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    })), u.createElement("div", {
      className: "col"
    }, u.createElement("textarea", {
      className: "d-and-d-equipment-indent",
      value: a.equipment ? a.equipment : "",
      onChange: function(i) {
        return l.updateCharacter("equipment", i.target.value);
      },
      rows: 10
    })), u.createElement("div", {
      className: "col-md-12"
    }, u.createElement("textarea", {
      value: a.equipment2 ? a.equipment2 : "",
      onChange: function(i) {
        return l.updateCharacter("equipment2", i.target.value);
      },
      rows: 4
    }))), u.createElement("label", {
      className: "d-and-d-title",
      style: {
        marginTop: "10px"
      }
    }, "Equipment"))), u.createElement("div", {
      className: "col-md-4"
    }, u.createElement("div", {
      className: "d-and-d-box gray",
      style: {
        marginBottom: "17px"
      }
    }, u.createElement("div", {
      className: "d-and-d-box white",
      style: {
        borderRadius: "8px 8px 0 0",
        marginBottom: "5px",
        paddingTop: "1px",
        paddingBottom: "5px"
      }
    }, u.createElement("textarea", {
      value: a.personalityTraits ? a.personalityTraits : "",
      onChange: function(i) {
        return l.updateCharacter("personalityTraits", i.target.value);
      },
      rows: 3
    }), u.createElement("label", {
      className: "d-and-d-title"
    }, "Personality Traits")), u.createElement("div", {
      className: "d-and-d-box white",
      style: {
        borderRadius: "0 0 0 0",
        marginBottom: "5px",
        paddingTop: "1px",
        paddingBottom: "5px"
      }
    }, u.createElement("textarea", {
      value: a.ideals ? a.ideals : "",
      onChange: function(i) {
        return l.updateCharacter("ideals", i.target.value);
      },
      rows: 3
    }), u.createElement("label", {
      className: "d-and-d-title"
    }, "Ideals")), u.createElement("div", {
      className: "d-and-d-box white",
      style: {
        borderRadius: "0 0 0 0",
        marginBottom: "5px",
        paddingTop: "1px",
        paddingBottom: "5px"
      }
    }, u.createElement("textarea", {
      value: a.bonds ? a.bonds : "",
      onChange: function(i) {
        return l.updateCharacter("bonds", i.target.value);
      },
      rows: 2
    }), u.createElement("label", {
      className: "d-and-d-title"
    }, "Bonds")), u.createElement("div", {
      className: "d-and-d-box white",
      style: {
        borderRadius: "0 0 8px 8px",
        marginBottom: "0px",
        paddingTop: "1px",
        paddingBottom: "4px"
      }
    }, u.createElement("textarea", {
      value: a.flaws ? a.flaws : "",
      onChange: function(i) {
        return l.updateCharacter("flaws", i.target.value);
      },
      rows: 2
    }), u.createElement("label", {
      className: "d-and-d-title"
    }, "Flaws"))), u.createElement("div", {
      className: "d-and-d-box mt-3"
    }, u.createElement("textarea", {
      style: {
        paddingBottom: "5px"
      },
      value: a.featuresTraits ? a.featuresTraits : "",
      onChange: function(i) {
        return l.updateCharacter("featuresTraits", i.target.value);
      },
      rows: 27
    }), u.createElement("label", {
      className: "d-and-d-title",
      style: {
        marginTop: "10px"
      }
    }, "Features & Traits"))))));
  }, t;
}(u.Component);
function ho(e) {
  function t(l) {
    if (console.log(l), l.target.files.length > 0) {
      if (console.log(l.target.files), l.target.files[0].size > 2e6) {
        window.alert("Image is too large. Max size is 2 Mb. Please reduce the size and upload again.");
        return;
      }
      var a = new FileReader();
      a.onload = function(o) {
        o.target && o.target.result && typeof o.target.result == "string" && e.onChange(e.name, o.target.result);
      }, a.readAsDataURL(l.target.files[0]);
    }
  }
  var n = "d-and-d-image";
  e.classes && (n += " " + e.classes);
  var r = "d-and-d-image-" + e.name;
  return u.createElement("div", {
    className: n,
    style: {
      backgroundImage: e.value ? "url(" + e.value + ")" : ""
    },
    onClick: function() {
      var a;
      return (a = document.getElementById(r)) === null || a === void 0 ? void 0 : a.click();
    }
  }, u.createElement("input", {
    style: {
      display: "none"
    },
    type: "file",
    id: r,
    accept: "image/*",
    onChange: function(a) {
      return t(a);
    }
  }));
}
var vo = {
  character: {}
}, ld = /* @__PURE__ */ function(e) {
  li(t, e);
  function t(r) {
    var l;
    return l = e.call(this, r) || this, r.defaultCharacter && (vo.character = r.defaultCharacter), l.state = vo, l;
  }
  var n = t.prototype;
  return n.updateCharacter = function(l, a) {
    var o = this.getCharacter(), i = {};
    Object.assign(i, o), i[l] = a, this.props.character || this.setState({
      character: i
    }), typeof this.props.onCharacterChanged == "function" && this.props.onCharacterChanged(i, l, a);
  }, n.getCharacter = function() {
    var l = this.state.character;
    return this.props.character && (l = this.props.character), l;
  }, n.render = function() {
    var l = this, a = this.getCharacter();
    return u.createElement("div", {
      className: "d-and-d-character-sheet container-xl mt-5 mb-5"
    }, u.createElement("div", null, u.createElement("div", {
      className: "row mb-4"
    }, u.createElement("div", {
      className: "col-md-3 pr-2 pl-2"
    }, u.createElement("div", {
      className: "d-and-d-page-title"
    }, "D&D"), u.createElement("div", {
      className: "d-and-d-attribute-collection char-name pr-3 pl-3"
    }, u.createElement("input", {
      type: "text",
      value: a.name ? a.name : "",
      onChange: function(i) {
        return l.updateCharacter("name", i.target.value);
      }
    })), u.createElement("label", {
      style: {
        width: "100%",
        textAlign: "right",
        textTransform: "uppercase",
        fontSize: "11px"
      }
    }, "Character Name")), u.createElement("div", {
      className: "col-md-9 pr-2 pl-2"
    }, u.createElement("div", {
      className: "d-and-d-attribute-collection pr-3 pl-3"
    }, u.createElement("div", {
      className: "row pl-3 pr-3"
    }, u.createElement("div", {
      className: "col-md-4 col-6 pl-0 pr-0"
    }, u.createElement("input", {
      type: "text",
      value: a.age ? a.age : "",
      onChange: function(i) {
        return l.updateCharacter("age", i.target.value);
      }
    }), u.createElement("label", null, "Age")), u.createElement("div", {
      className: "col-md-4 col-6 pl-0 pr-0"
    }, u.createElement("input", {
      type: "text",
      value: a.height ? a.height : "",
      onChange: function(i) {
        return l.updateCharacter("height", i.target.value);
      }
    }), u.createElement("label", null, "Height")), u.createElement("div", {
      className: "col-md-4 col-6 pl-0 pr-0"
    }, u.createElement("input", {
      type: "text",
      value: a.weight ? a.weight : "",
      onChange: function(i) {
        return l.updateCharacter("weight", i.target.value);
      }
    }), u.createElement("label", null, "Weight"))), u.createElement("div", {
      className: "row pl-3 pr-3"
    }, u.createElement("div", {
      className: "col-md-4 col-6 pl-0 pr-0"
    }, u.createElement("input", {
      type: "text",
      value: a.eyes ? a.eyes : "",
      onChange: function(i) {
        return l.updateCharacter("eyes", i.target.value);
      }
    }), u.createElement("label", null, "Eyes")), u.createElement("div", {
      className: "col-md-4 col-6 pl-0 pr-0"
    }, u.createElement("input", {
      type: "text",
      value: a.skin ? a.skin : "",
      onChange: function(i) {
        return l.updateCharacter("skin", i.target.value);
      }
    }), u.createElement("label", null, "Skin")), u.createElement("div", {
      className: "col-md-4 col-6 pl-0 pr-0"
    }, u.createElement("input", {
      type: "text",
      value: a.hair ? a.hair : "",
      onChange: function(i) {
        return l.updateCharacter("hair", i.target.value);
      }
    }), u.createElement("label", null, "Hair")))))), u.createElement("div", {
      className: "row"
    }, u.createElement("div", {
      className: "col-md-4"
    }, u.createElement("div", {
      className: "d-and-d-box square"
    }, u.createElement(ho, {
      name: "appearance",
      value: a.appearance,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }), u.createElement("label", {
      className: "d-and-d-title",
      style: {
        marginTop: "10px"
      }
    }, "Character Appearance")), u.createElement("div", {
      className: "d-and-d-box mt-3"
    }, u.createElement("textarea", {
      style: {
        paddingBottom: "5px"
      },
      value: a.backstory ? a.backstory : "",
      onChange: function(i) {
        return l.updateCharacter("backstory", i.target.value);
      },
      rows: 26
    }), u.createElement("label", {
      className: "d-and-d-title",
      style: {
        marginTop: "10px"
      }
    }, "Character Backstory"))), u.createElement("div", {
      className: "col-md-8"
    }, u.createElement("div", {
      className: "d-and-d-box"
    }, u.createElement("div", {
      className: "row"
    }, u.createElement("div", {
      className: "col-md-6 border-right"
    }, u.createElement("div", {
      className: "d-and-d-gray-text",
      style: {
        paddingBottom: "1px"
      }
    }, u.createElement("label", {
      style: {
        width: "70px"
      }
    }, "Faction Rank"), u.createElement("input", {
      type: "text",
      style: {
        width: "calc(100% - 70px)"
      },
      className: "d-and-d-linput",
      value: a.factionRank ? a.factionRank : "",
      onChange: function(i) {
        return l.updateCharacter("factionRank", i.target.value);
      }
    })), u.createElement("textarea", {
      style: {
        paddingBottom: "5px"
      },
      value: a.allies ? a.allies : "",
      onChange: function(i) {
        return l.updateCharacter("allies", i.target.value);
      },
      rows: 16
    })), u.createElement("div", {
      className: "col-md-6"
    }, u.createElement("div", {
      className: "d-and-d-box gray noborder",
      style: {
        marginBottom: "13px"
      }
    }, u.createElement("div", {
      className: "d-and-d-faction-input"
    }, u.createElement("label", null, "Faction"), u.createElement("input", {
      type: "text",
      value: a.faction ? a.faction : "",
      onChange: function(i) {
        return l.updateCharacter("faction", i.target.value);
      }
    })), u.createElement(ho, {
      classes: "faction",
      name: "factionImg",
      value: a.factionImg,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    })), u.createElement("textarea", {
      style: {
        paddingBottom: "5px"
      },
      value: a.allies2 ? a.allies2 : "",
      onChange: function(i) {
        return l.updateCharacter("allies2", i.target.value);
      },
      rows: 3
    }))), u.createElement("label", {
      className: "d-and-d-title",
      style: {
        marginTop: "10px"
      }
    }, "Allies & Organisations")), u.createElement("div", {
      className: "d-and-d-box mt-3"
    }, u.createElement("div", {
      className: "row"
    }, u.createElement("div", {
      className: "col-md-6 border-right"
    }, u.createElement("textarea", {
      style: {
        paddingBottom: "5px"
      },
      value: a.additionalFeatures ? a.additionalFeatures : "",
      onChange: function(i) {
        return l.updateCharacter("additionalFeatures", i.target.value);
      },
      rows: 13
    })), u.createElement("div", {
      className: "col-md-6"
    }, u.createElement("textarea", {
      style: {
        paddingBottom: "5px"
      },
      value: a.additionalFeatures2 ? a.additionalFeatures2 : "",
      onChange: function(i) {
        return l.updateCharacter("additionalFeatures2", i.target.value);
      },
      rows: 13
    }))), u.createElement("label", {
      className: "d-and-d-title",
      style: {
        marginTop: "10px"
      }
    }, "Additional Features & Traits")), u.createElement("div", {
      className: "d-and-d-box mt-3"
    }, u.createElement("div", {
      className: "row"
    }, u.createElement("div", {
      className: "col-md-6 border-right"
    }, u.createElement(ur, {
      classes: "m-2 rounded rounded-sides wide-input",
      label: "Total Non-Consumable Magic Items",
      name: "totalNonConsumableMagicItems",
      value: a.totalNonConsumableMagicItems,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }), u.createElement("textarea", {
      style: {
        paddingBottom: "5px",
        marginTop: "2px"
      },
      value: a.treasure ? a.treasure : "",
      onChange: function(i) {
        return l.updateCharacter("treasure", i.target.value);
      },
      rows: 8
    })), u.createElement("div", {
      className: "col-md-6"
    }, u.createElement("textarea", {
      style: {
        paddingBottom: "5px",
        marginTop: "4px"
      },
      value: a.treasure2 ? a.treasure2 : "",
      onChange: function(i) {
        return l.updateCharacter("treasure2", i.target.value);
      },
      rows: 10
    }))), u.createElement("label", {
      className: "d-and-d-title",
      style: {
        marginTop: "4px"
      }
    }, "Treasure"))))));
  }, t;
}(u.Component);
function Ee(e) {
  function t(a, o, i) {
    var s = n().slice();
    s[a][o] = i, e.onChange(e.name, s);
  }
  function n() {
    var a = e.value;
    for (a || (a = []); a.length < e.rows; )
      a.push({});
    return a;
  }
  function r() {
    var a = 6;
    e.slotsValue != null && e.slotsValue !== "" && Number(e.slotsValue) != null && (a = Number(e.slotsValue));
    for (var o = [], i = function(v) {
      o.push(u.createElement("div", {
        key: "d-and-d-table-slot-" + e.name + v,
        className: e.slotsUsedValue && e.slotsUsedValue >= v ? "d-and-d-skill-circle active" : "d-and-d-skill-circle",
        onClick: function() {
          return e.onChange(e.slotsUsedName, e.slotsUsedValue === v ? null : v);
        }
      }));
    }, s = 1; s <= a; s++)
      i(s);
    return o;
  }
  var l = "d-and-d-spelllist";
  return e.classes && (l += " " + e.classes), u.createElement("div", {
    className: l,
    style: e.style
  }, e.showLabels ? u.createElement("div", {
    className: "d-and-d-spell-header-labels"
  }, u.createElement("label", {
    style: {
      width: "20px"
    }
  }, "Spell Level"), u.createElement("label", {
    style: {
      width: "80px"
    }
  }, "Slots Total"), u.createElement("label", {
    style: {
      width: "calc(100% - 100px)"
    }
  }, "Slots Remaining")) : null, u.createElement("div", {
    className: "d-and-d-spell-header"
  }, u.createElement("div", {
    className: "d-and-d-spell-level"
  }, e.level), e.level === 0 ? u.createElement("div", {
    className: "d-and-d-spell-slots"
  }, u.createElement("label", null, "Cantrips")) : u.createElement("div", {
    className: "d-and-d-spell-slots"
  }, u.createElement("div", {
    className: "d-and-d-spell-slots-total"
  }, u.createElement("input", {
    type: "text",
    value: e.slotsValue ? e.slotsValue : "",
    onChange: function(o) {
      return e.onChange(e.slotsName, o.target.value);
    }
  })), u.createElement("div", {
    className: "d-and-d-spell-slots-remaining"
  }, r()))), u.createElement("table", null, e.showLabels ? u.createElement("thead", null, u.createElement("tr", null, u.createElement("th", {
    style: {
      width: "30px",
      position: "absolute",
      left: "-7px"
    }
  }, "Prepared"), u.createElement("th", null, "Spell Name"))) : null, u.createElement("tbody", null, n().map(function(a, o) {
    return u.createElement("tr", {
      key: "d-and-d-table-row-" + e.name + o
    }, e.level > 0 ? u.createElement("td", {
      className: "d-and-d-spell-prepared"
    }, u.createElement("div", {
      className: a.prepared ? "d-and-d-skill-circle active" : "d-and-d-skill-circle",
      onClick: function() {
        return t(o, "prepared", !a.prepared);
      }
    })) : null, u.createElement("td", null, u.createElement("input", {
      type: "text",
      value: a.name ? a.name : "",
      onChange: function(s) {
        return t(o, "name", s.target.value);
      }
    })));
  }))));
}
var go = {
  character: {}
}, ad = /* @__PURE__ */ function(e) {
  li(t, e);
  function t(r) {
    var l;
    return l = e.call(this, r) || this, r.defaultCharacter && (go.character = r.defaultCharacter), l.state = go, l;
  }
  var n = t.prototype;
  return n.updateCharacter = function(l, a) {
    var o = this.getCharacter(), i = {};
    Object.assign(i, o), i[l] = a, this.props.character || this.setState({
      character: i
    }), typeof this.props.onCharacterChanged == "function" && this.props.onCharacterChanged(i, l, a);
  }, n.getCharacter = function() {
    var l = this.state.character;
    return this.props.character && (l = this.props.character), l;
  }, n.render = function() {
    var l = this, a = this.getCharacter();
    return u.createElement("div", {
      className: "d-and-d-character-sheet container-xl mt-5 mb-5"
    }, u.createElement("div", null, u.createElement("div", {
      className: "row mb-4"
    }, u.createElement("div", {
      className: "col-md-3 pr-2 pl-2"
    }, u.createElement("div", {
      className: "d-and-d-page-title"
    }, "D&D"), u.createElement("div", {
      className: "d-and-d-attribute-collection char-name pr-3 pl-3"
    }, u.createElement("input", {
      type: "text",
      value: a.spellcastingClass ? a.spellcastingClass : "",
      onChange: function(i) {
        return l.updateCharacter("spellcastingClass", i.target.value);
      }
    })), u.createElement("label", {
      style: {
        width: "100%",
        textAlign: "right",
        textTransform: "uppercase",
        fontSize: "11px"
      }
    }, "Spellcasting Class/Ability")), u.createElement("div", {
      className: "col-md-9 pr-2 pl-2",
      style: {
        marginTop: "18px"
      }
    }, u.createElement("div", {
      className: "d-and-d-attribute-collection gray pr-3 pl-3"
    }, u.createElement("div", {
      className: "row pl-3 pr-3"
    }, u.createElement("div", {
      className: "col-4 pr-4 pl-4"
    }, u.createElement(jt, {
      name: "preparedSpellsTotal",
      value: a.preparedSpellsTotal,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }), u.createElement("label", {
      style: {
        textTransform: "none",
        width: "100%",
        textAlign: "center",
        marginBottom: "0"
      }
    }, "Prepared Spells"), u.createElement("label", {
      style: {
        textTransform: "none",
        width: "100%",
        textAlign: "center",
        marginBottom: "0"
      }
    }, "Total")), u.createElement("div", {
      className: "col-4 pr-4 pl-4"
    }, u.createElement(jt, {
      name: "spellSaveDC",
      value: a.spellSaveDC,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }), u.createElement("label", {
      style: {
        textTransform: "none",
        width: "100%",
        textAlign: "center",
        marginBottom: "0"
      }
    }, "Spell Save DC")), u.createElement("div", {
      className: "col-4 pr-4 pl-4"
    }, u.createElement(jt, {
      name: "spellAttackBonus",
      value: a.spellAttackBonus,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }), u.createElement("label", {
      style: {
        textTransform: "none",
        width: "100%",
        textAlign: "center",
        marginBottom: "0"
      }
    }, "Spell Attack"), u.createElement("label", {
      style: {
        textTransform: "none",
        width: "100%",
        textAlign: "center",
        marginBottom: "0"
      }
    }, "Bonus")))))), u.createElement("div", {
      className: "row"
    }, u.createElement("div", {
      className: "col-md-4"
    }, u.createElement("div", {
      className: "d-and-d-box"
    }, u.createElement(Ee, {
      level: 0,
      rows: 9,
      name: "cantrips",
      value: a.cantrips,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      },
      style: {
        marginBottom: "23px"
      }
    }), u.createElement(Ee, {
      level: 1,
      rows: 12,
      showLabels: !0,
      name: "lvl1Spells",
      slotsName: "lvl1SpellSlotsTotal",
      slotsUsedName: "lvl1SpellSlotsUsed",
      value: a.lvl1Spells,
      slotsValue: a.lvl1SpellSlotsTotal,
      slotsUsedValue: a.lvl1SpellSlotsUsed,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }), u.createElement(Ee, {
      level: 2,
      rows: 13,
      name: "lvl2Spells",
      slotsName: "lvl2SpellSlotsTotal",
      slotsUsedName: "lvl2SpellSlotsUsed",
      value: a.lvl2Spells,
      slotsValue: a.lvl2SpellSlotsTotal,
      slotsUsedValue: a.lvl2SpellSlotsUsed,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }))), u.createElement("div", {
      className: "col-md-4"
    }, u.createElement("div", {
      className: "d-and-d-box"
    }, u.createElement(Ee, {
      level: 3,
      rows: 13,
      name: "lvl3Spells",
      slotsName: "lvl3SpellSlotsTotal",
      slotsUsedName: "lvl3SpellSlotsUsed",
      value: a.lvl3Spells,
      slotsValue: a.lvl3SpellSlotsTotal,
      slotsUsedValue: a.lvl3SpellSlotsUsed,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }), u.createElement(Ee, {
      level: 4,
      rows: 13,
      name: "lvl4Spells",
      slotsName: "lvl4SpellSlotsTotal",
      slotsUsedName: "lvl4SpellSlotsUsed",
      value: a.lvl4Spells,
      slotsValue: a.lvl4SpellSlotsTotal,
      slotsUsedValue: a.lvl4SpellSlotsUsed,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }), u.createElement(Ee, {
      level: 5,
      rows: 9,
      name: "lvl5Spells",
      slotsName: "lvl5SpellSlotsTotal",
      slotsUsedName: "lvl5SpellSlotsUsed",
      value: a.lvl5Spells,
      slotsValue: a.lvl5SpellSlotsTotal,
      slotsUsedValue: a.lvl5SpellSlotsUsed,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }))), u.createElement("div", {
      className: "col-md-4"
    }, u.createElement("div", {
      className: "d-and-d-box"
    }, u.createElement(Ee, {
      level: 6,
      rows: 9,
      name: "lvl6Spells",
      slotsName: "lvl6SpellSlotsTotal",
      slotsUsedName: "lvl6SpellSlotsUsed",
      value: a.lvl6Spells,
      slotsValue: a.lvl6SpellSlotsTotal,
      slotsUsedValue: a.lvl6SpellSlotsUsed,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }), u.createElement(Ee, {
      level: 7,
      rows: 9,
      name: "lvl7Spells",
      slotsName: "lvl7SpellSlotsTotal",
      slotsUsedName: "lvl7SpellSlotsUsed",
      value: a.lvl7Spells,
      slotsValue: a.lvl7SpellSlotsTotal,
      slotsUsedValue: a.lvl7SpellSlotsUsed,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }), u.createElement(Ee, {
      level: 8,
      rows: 7,
      name: "lvl8Spells",
      slotsName: "lvl8SpellSlotsTotal",
      slotsUsedName: "lvl8SpellSlotsUsed",
      value: a.lvl8Spells,
      slotsValue: a.lvl8SpellSlotsTotal,
      slotsUsedValue: a.lvl8SpellSlotsUsed,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }), u.createElement(Ee, {
      level: 9,
      rows: 7,
      name: "lvl9Spells",
      slotsName: "lvl9SpellSlotsTotal",
      slotsUsedName: "lvl9SpellSlotsUsed",
      value: a.lvl9Spells,
      slotsValue: a.lvl9SpellSlotsTotal,
      slotsUsedValue: a.lvl9SpellSlotsUsed,
      onChange: function(i, s) {
        l.updateCharacter(i, s);
      }
    }))))));
  }, t;
}(u.Component);
const Ds = 1, Fs = "nat1.characterCreator.active", zs = "nat1.characterCreator.sheet", Ls = "nat1.characterCreator.footerSheet", yo = window.NAT1_COMPENDIUM_URL || null, Kn = [
  { id: "stats", label: "Stats", Sheet: rd },
  { id: "profile", label: "Profile", Sheet: ld },
  { id: "spells", label: "Spells", Sheet: ad }
];
function ze() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
function id() {
  try {
    return ze() && ze().getItem(Fs) === "true";
  } catch {
    return !1;
  }
}
function js(e) {
  try {
    const t = ze();
    t && t.setItem(Fs, e ? "true" : "false");
  } catch {
  }
}
function Gr() {
  try {
    const e = ze() && ze().getItem(zs);
    if (!e) return new or();
    const t = JSON.parse(e), n = t && t.character ? t.character : t;
    return Object.assign(new or(), n);
  } catch {
    return new or();
  }
}
function Jr(e) {
  try {
    const t = ze();
    t && t.setItem(zs, JSON.stringify({ version: Ds, savedAt: Date.now(), character: e }));
  } catch {
  }
}
function od() {
  if (yo) return yo;
  try {
    const e = window.location;
    return e.pathname.includes("/compendium/") ? new URL("index.html", e.href).href : new URL("../../compendium/index.html", e.href).href;
  } catch {
    return "../../compendium/index.html";
  }
}
function Us() {
  window.location.href = od();
}
function As(e) {
  const t = e || Gr();
  Jr(t);
  const n = { version: Ds, savedAt: (/* @__PURE__ */ new Date()).toISOString(), sheet: t };
  try {
    window.dispatchEvent(new CustomEvent("nat1:sheet-save", { detail: n }));
  } catch {
  }
  return n;
}
function Vs() {
  Jr(Gr()), js(!1), Us();
}
function ud(e) {
  e && Jr(e), js(!0), Us();
}
function Hs(e) {
  const [t, n] = xt.useState(() => Gr()), [r, l] = xt.useState(Kn[0].id), [a, o] = xt.useState(""), i = xt.useCallback((v) => {
    const E = Object.assign(new or(), v);
    n(E), Jr(E);
  }, []), d = (Kn.find((v) => v.id === r) || Kn[0]).Sheet;
  return u.createElement(
    u.Fragment,
    null,
    u.createElement(
      "nav",
      { className: "nat1-toolbar", role: "tablist", "aria-label": "Sheet pages" },
      // Cancel — further LEFT
      u.createElement("button", { type: "button", className: "nat1-btn nat1-btn--cancel nat1-toolbar__left", "data-action": "cancel", onClick: () => Vs() }, "Cancel"),
      // Stats / Profile / Spells
      u.createElement(
        "div",
        { className: "nat1-tabs" },
        Kn.map((v) => u.createElement("button", {
          key: v.id,
          type: "button",
          role: "tab",
          className: "nat1-tab",
          "aria-selected": r === v.id,
          "data-page": v.id,
          onClick: () => l(v.id)
        }, v.label))
      ),
      // Save + Browse — further RIGHT
      u.createElement(
        "div",
        { className: "nat1-toolbar__right" },
        u.createElement("button", { type: "button", className: "nat1-btn nat1-btn--save", "data-action": "save", onClick: () => {
          As(t), o("Saved");
        } }, "Save"),
        u.createElement("button", { type: "button", className: "nat1-btn nat1-btn--browse", "data-action": "browse", onClick: () => ud(t) }, "Browse")
      )
    ),
    u.createElement("div", { className: "nat1-status", role: "status", "aria-live": "polite" }, a),
    u.createElement(
      "div",
      { className: "nat1-sheet-wrap" },
      u.createElement(d, { character: t, onCharacterChanged: i })
    )
  );
}
function sd() {
  try {
    const e = ze() && ze().getItem(Ls);
    return e === null ? !0 : e === "true";
  } catch {
    return !0;
  }
}
function cd(e) {
  try {
    const t = ze();
    t && t.setItem(Ls, e ? "true" : "false");
  } catch {
  }
}
function Bs() {
  if (typeof document > "u") return null;
  if (!id())
    return fd(), null;
  if (document.getElementById("nat1-footer")) return document.getElementById("nat1-footer");
  const e = document.createElement("footer");
  e.id = "nat1-footer", e.className = "nat1-footer", e.innerHTML = '<div id="nat1-sheet-dock" class="nat1-footer__sheet" hidden></div><div class="nat1-footer__bar"><span class="nat1-footer__tag" data-nat1-tag>You are in the process of creating a sheet.</span><button type="button" class="nat1-btn nat1-btn--cancel" data-action="cancel">Cancel</button><button type="button" class="nat1-btn nat1-btn--reveal" data-action="reveal" aria-expanded="false">Show sheet</button><button type="button" class="nat1-btn nat1-btn--save" data-action="save">Save</button></div>', (document.body || document.documentElement).appendChild(e);
  const t = e.querySelector("#nat1-sheet-dock");
  return Ms.render(u.createElement(Hs), t), Eo(e, sd()), e.querySelector('.nat1-footer__bar [data-action="cancel"]').addEventListener("click", () => Vs()), e.querySelector('.nat1-footer__bar [data-action="save"]').addEventListener("click", () => {
    As(Gr());
  }), e.querySelector('.nat1-footer__bar [data-action="reveal"]').addEventListener("click", () => {
    const n = !t.hidden;
    Eo(e, n), cd(n);
  }), e;
}
function Eo(e, t) {
  const n = e.querySelector("#nat1-sheet-dock"), r = e.querySelector('[data-action="reveal"]');
  n && (n.hidden = t), r && (r.setAttribute("aria-expanded", t ? "false" : "true"), r.textContent = t ? "Show sheet" : "Hide sheet");
}
function fd() {
  const e = document.getElementById("nat1-footer");
  e && e.remove();
}
function dd(e, t) {
  const n = typeof e == "string" ? document.getElementById(e) : e;
  return n ? (Ms.render(u.createElement(Hs, t || {}), n), n) : null;
}
function Co() {
  if (typeof document > "u") return;
  const e = document.getElementById("nat1-sheet-root");
  e && dd(e), Bs();
}
function pd() {
  try {
    Bs();
  } catch {
  }
}
typeof window < "u" && (document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", Co) : Co());
export {
  yo as COMPENDIUM_URL,
  Ls as FOOTER_COLLAPSED_KEY,
  Hs as Nat1Sheet,
  Kn as PAGES,
  zs as SHEET_KEY,
  Ds as SHEET_VERSION,
  Fs as TAG_KEY,
  ud as browse,
  Vs as cancel,
  od as compendiumUrl,
  Us as goToCompendium,
  Bs as injectFooter,
  id as isTagActive,
  Gr as loadSheet,
  dd as mountCreator,
  pd as nat1InjectFooter,
  Jr as persistSheet,
  fd as removeFooter,
  As as save,
  js as setTag
};
