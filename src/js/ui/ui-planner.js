Object.assign(UI, {
        // ================= 大屏旅行计划与预算管家（区分计划与实际历史足迹 · 支持一键转化、CSV 与超清长图导出） =================
        _activePlanId: '',
        _activePlannerTab: 'schedule',
        _editingPlanItemId: '',

        getPlannerCategoryMeta(cat) {
            const map = {
                transport: { label: '交通出行', emoji: '✈️', color: '#38bdf8', badgeCls: 'bg-sky-400/20 text-sky-200 border-sky-300/40' },
                hotel: { label: '酒店住宿', emoji: '🏨', color: '#c084fc', badgeCls: 'bg-violet-400/20 text-violet-200 border-violet-300/40' },
                sight: { label: '景点玩乐', emoji: '🏛️', color: '#fbbf24', badgeCls: 'bg-amber-400/20 text-amber-200 border-amber-300/40' },
                food: { label: '餐厅美食', emoji: '🍜', color: '#fb7185', badgeCls: 'bg-rose-400/20 text-rose-200 border-rose-300/40' },
                shopping: { label: '购物其他', emoji: '🛍️', color: '#34d399', badgeCls: 'bg-emerald-400/20 text-emerald-200 border-emerald-300/40' }
            };
            return map[cat] || map.sight;
        },

        getPlannerBookStatusMeta(st) {
            const map = {
                pending: { label: '⏳ 待预订', cls: 'bg-slate-700/60 text-slate-300 border-slate-500/40' },
                booked: { label: '✅ 已预订', cls: 'bg-sky-400/20 text-sky-200 border-sky-300/40' },
                ticketed: { label: '🎫 已出票/已付', cls: 'bg-amber-400/20 text-amber-200 border-amber-300/40' },
                done: { label: '🏁 已完成', cls: 'bg-emerald-400/20 text-emerald-200 border-emerald-300/40' }
            };
            return map[st] || map.pending;
        },

        ensureDefaultTravelPlan(forTripId = '') {
            AppState.travelPlans = Array.isArray(AppState.travelPlans) ? AppState.travelPlans : [];
            if (forTripId) {
                const byTrip = AppState.travelPlans.find(p => p.tripId === forTripId);
                if (byTrip) return byTrip;
                const trip = (AppState.trips || []).find(t => t.id === forTripId);
                if (trip) {
                    const created = {
                        id: 'plan_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
                        tripId: trip.id,
                        title: `${trip.title} · 计划与预算书`,
                        citiesText: trip.destination || '',
                        startDate: trip.startDate || GeoUtils.getLocalDateStr(),
                        endDate: trip.endDate || trip.startDate || GeoUtils.getLocalDateStr(),
                        currency: 'CNY',
                        totalBudget: 15000,
                        travelers: 1,
                        costViewMode: 'total',
                        items: [],
                        todos: [],
                        docs: [],
                        packing: []
                    };
                    AppState.travelPlans.unshift(created);
                    AppState.markDirty();
                    return created;
                }
            }
            if (!AppState.travelPlans.length) {
                const wishCities = Object.keys(AppState.wishlist || {}).map(id => AppState.getCityById(id)?.name).filter(Boolean).slice(0, 5);
                AppState.travelPlans.push({
                    id: 'plan_default_' + Date.now(),
                    tripId: '',
                    title: wishCities.length ? `下一站 · ${wishCities.slice(0, 2).join('·')}旅行计划` : '下一次环球星迹旅行计划',
                    citiesText: wishCities.join(', '),
                    startDate: GeoUtils.getLocalDateStr(),
                    endDate: GeoUtils.getLocalDateStr(),
                    currency: 'CNY',
                    totalBudget: 12000,
                    travelers: 1,
                    costViewMode: 'total',
                    items: [],
                    todos: [
                        { id: 'td_1', text: '确认往返机票与选座', done: false },
                        { id: 'td_2', text: '预订核心商圈住宿酒店', done: false }
                    ],
                    docs: [],
                    packing: []
                });
            }
            return AppState.travelPlans[0];
        },

        populatePlannerCurrencySelects() {
            const optsHtml = CurrencyRateService.CURRENCIES.map(([code, sym, label]) =>
                `<option value="${code}">${this.escapeHtml(label)} (${this.escapeHtml(sym)})</option>`
            ).join('');
            ['plannerCurrencySelect', 'planItemCurrency'].forEach(id => {
                const sel = document.getElementById(id);
                if (!sel) return;
                const prev = sel.value;
                sel.innerHTML = optsHtml;
                if (prev) sel.value = CurrencyRateService.normalizeCode(prev);
            });
        },

        formatCnyValue(val) {
            const num = Number(val) || 0;
            const abs = Math.abs(num);
            const rounded = Math.abs(abs - Math.round(abs)) < 0.05 ? Math.round(num) : Number(num.toFixed(1));
            return rounded < 0 ? `-¥${Math.abs(rounded).toLocaleString()}` : `¥${rounded.toLocaleString()}`;
        },

        openTripPlannerModal(forTripId = '') {
            this.populatePlannerCurrencySelects();
            CurrencyRateService.ensureFreshRates();
            const plan = this.ensureDefaultTravelPlan(forTripId);
            this._activePlanId = plan.id;
            this.resetPlannerRowForm();
            this.renderTripPlannerModal();
            document.getElementById('tripPlannerBudgetModal').classList.remove('hidden');
        },

        createNewTravelPlan() {
            UndoManager.record('新建旅行计划书');
            AppState.travelPlans = AppState.travelPlans || [];
            const plan = {
                id: 'plan_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
                tripId: '',
                title: `新旅行计划 #${AppState.travelPlans.length + 1}`,
                citiesText: '',
                startDate: GeoUtils.getLocalDateStr(),
                endDate: GeoUtils.getLocalDateStr(),
                currency: 'CNY',
                totalBudget: 10000,
                travelers: 1,
                costViewMode: 'total',
                items: [],
                todos: [],
                docs: [],
                packing: []
            };
            AppState.travelPlans.unshift(plan);
            AppState.markDirty();
            this._activePlanId = plan.id;
            this.resetPlannerRowForm();
            this.renderTripPlannerModal();
            this.showToast('已创建新的空白旅行计划与预算表', 'success', { undo: true });
        },

        getActiveTravelPlan() {
            const list = AppState.travelPlans || [];
            return list.find(p => p.id === this._activePlanId) || list[0] || null;
        },

        syncActivePlanMeta() {
            const plan = this.getActiveTravelPlan();
            if (!plan) return;
            plan.title = document.getElementById('plannerTitleInput').value.trim() || '未命名旅行计划';
            plan.citiesText = document.getElementById('plannerCitiesInput').value.trim();
            plan.startDate = document.getElementById('plannerStartInput').value || '';
            plan.endDate = document.getElementById('plannerEndInput').value || plan.startDate;
            plan.travelers = Math.max(1, Math.min(99, Math.round(Number(document.getElementById('plannerTravelersInput')?.value) || 1)));
            plan.currency = CurrencyRateService.normalizeCode(document.getElementById('plannerCurrencySelect').value || 'CNY');
            plan.totalBudget = Math.max(0, Number(document.getElementById('plannerTotalBudgetInput').value) || 0);
            AppState.markDirty({ debounce: true });
            this.renderTripPlannerModal();
        },

        deleteActiveTravelPlan() {
            const plan = this.getActiveTravelPlan();
            if (!plan) return;
            this.openConfirm('删除旅行计划书', `确定要删除计划书「${plan.title}」吗？`, () => {
                UndoManager.record(`删除计划书「${plan.title}」`);
                AppState.travelPlans = (AppState.travelPlans || []).filter(p => p.id !== plan.id);
                AppState.markDirty();
                const next = this.ensureDefaultTravelPlan();
                this._activePlanId = next.id;
                this.renderTripPlannerModal();
                this.showToast('已删除该份旅行计划书', 'info', { undo: true });
            });
        },

        renderTripPlannerModal() {
            this.populatePlannerCurrencySelects();
            const plan = this.getActiveTravelPlan();
            if (!plan) return;
            this._activePlanId = plan.id;
            const travelers = Math.max(1, Math.min(99, Math.round(Number(plan.travelers) || 1)));
            const isPerPerson = plan.costViewMode === 'perPerson';
            const divisor = isPerPerson ? travelers : 1;
            const planCurCode = CurrencyRateService.normalizeCode(plan.currency || 'CNY');

            const sel = document.getElementById('plannerSelect');
            if (sel) {
                sel.innerHTML = (AppState.travelPlans || []).map(p => `<option value="${this.escapeHtml(p.id)}">${this.escapeHtml(p.title)}</option>`).join('');
                sel.value = plan.id;
            }
            document.getElementById('plannerTitleInput').value = plan.title || '';
            document.getElementById('plannerCitiesInput').value = plan.citiesText || '';
            document.getElementById('plannerStartInput').value = plan.startDate || '';
            document.getElementById('plannerEndInput').value = plan.endDate || '';
            const travEl = document.getElementById('plannerTravelersInput');
            if (travEl && document.activeElement !== travEl) travEl.value = String(travelers);
            document.getElementById('plannerCurrencySelect').value = planCurCode;
            const budEl = document.getElementById('plannerTotalBudgetInput');
            if (budEl && document.activeElement !== budEl) budEl.value = plan.totalBudget || '';
            if (!this._editingPlanItemId) {
                const dateEl = document.getElementById('planItemDate');
                if (dateEl && !dateEl.value) dateEl.value = plan.startDate || GeoUtils.getLocalDateStr();
            }

            // 切换「总花费 / 人均花费」按钮态与汇率状态提示
            const btnTotal = document.getElementById('btnPlannerViewTotal');
            const btnPer = document.getElementById('btnPlannerViewPerPerson');
            if (btnTotal && btnPer) {
                btnTotal.className = !isPerPerson
                    ? 'px-2.5 py-0.5 rounded-lg bg-sky-400 text-slate-950 font-bold transition'
                    : 'px-2.5 py-0.5 rounded-lg text-slate-300 hover:text-white transition';
                btnPer.className = isPerPerson
                    ? 'px-2.5 py-0.5 rounded-lg bg-sky-400 text-slate-950 font-bold transition'
                    : 'px-2.5 py-0.5 rounded-lg text-slate-300 hover:text-white transition';
            }
            const fxEl = document.getElementById('plannerFxStatusText');
            if (fxEl) fxEl.textContent = CurrencyRateService.getStatusText();

            const items = Array.isArray(plan.items) ? plan.items : [];
            const statusBadge = document.getElementById('plannerStatusBadge');
            if (statusBadge) {
                statusBadge.textContent = `📝 独立计划书 · ${items.length} 项安排 · ${travelers} 人（${isPerPerson ? '当前按人均人民币显示' : '当前按总花费人民币显示'}）`;
            }

            // 统一按实时汇率折算为人民币 (CNY) 汇总预算、预计支出、实际支出及 5 分类汇总
            let estCnyTotal = 0, actCnyTotal = 0;
            const byCatCny = { transport: 0, hotel: 0, sight: 0, food: 0, shopping: 0 };
            for (const it of items) {
                const itCur = CurrencyRateService.normalizeCode(it.currency || planCurCode);
                const eCny = CurrencyRateService.toCny(Number(it.estCost) || 0, itCur);
                const aCny = CurrencyRateService.toCny(Number(it.actCost) || 0, itCur);
                estCnyTotal += eCny;
                actCnyTotal += aCny;
                const effective = aCny > 0 ? aCny : eCny;
                byCatCny[it.cat || 'sight'] = (byCatCny[it.cat || 'sight'] || 0) + effective;
            }
            const budgetCny = CurrencyRateService.toCny(Number(plan.totalBudget) || 0, planCurCode);
            const usedRefCny = actCnyTotal > 0 ? actCnyTotal : estCnyTotal;
            const remainCny = budgetCny - usedRefCny;

            const strip = document.getElementById('plannerBudgetSummaryStrip');
            if (strip) {
                const scopeTag = isPerPerson ? `人均 (${travelers}人)` : (travelers > 1 ? `总计 (${travelers}人)` : '总计');
                const cards = [
                    [`${isPerPerson ? '人均' : '总'}预算 / 剩余 (${scopeTag})`, `${this.formatCnyValue(budgetCny / divisor)} / ${this.formatCnyValue(remainCny / divisor)}`, remainCny >= 0 ? 'text-emerald-300' : 'text-rose-300'],
                    [`${isPerPerson ? '人均' : ''}预计 / 实际支出 (CNY)`, `${this.formatCnyValue(estCnyTotal / divisor)} / ${this.formatCnyValue(actCnyTotal / divisor)}`, 'text-amber-300'],
                    [`✈️ 交通${isPerPerson ? '人均' : '费用'}`, this.formatCnyValue(byCatCny.transport / divisor), 'text-sky-300'],
                    [`🏨 住宿${isPerPerson ? '人均' : '费用'}`, this.formatCnyValue(byCatCny.hotel / divisor), 'text-violet-300'],
                    [`🍜 餐饮${isPerPerson ? '人均' : '费用'}`, this.formatCnyValue(byCatCny.food / divisor), 'text-rose-300'],
                    [`🏛️ 门票购物${isPerPerson ? '人均' : ''}`, this.formatCnyValue((byCatCny.sight + byCatCny.shopping) / divisor), 'text-cyan-300']
                ];
                strip.innerHTML = cards.map(([k, v, cls]) => `<div class="glass-subtle rounded-xl px-3 py-2"><div class="text-[10px] text-slate-400 truncate">${this.escapeHtml(k)}</div><div class="font-mono font-bold text-xs sm:text-sm ${cls} mt-0.5 truncate">${this.escapeHtml(v)}</div></div>`).join('');
            }

            // Tab 切换
            const isSched = (this._activePlannerTab || 'schedule') === 'schedule';
            document.getElementById('plannerSchedulePane')?.classList.toggle('hidden', !isSched);
            document.getElementById('plannerChecklistsPane')?.classList.toggle('hidden', isSched);
            document.querySelectorAll('.planner-tab-btn').forEach(btn => {
                const act = (btn.dataset.plannerTab || 'schedule') === (this._activePlannerTab || 'schedule');
                btn.className = act
                    ? 'planner-tab-btn px-3.5 py-1.5 rounded-xl bg-sky-400/25 text-sky-100 border border-sky-300/45 font-bold transition'
                    : 'planner-tab-btn px-3.5 py-1.5 rounded-xl glass-subtle text-slate-300 hover:bg-white/10 transition';
            });

            // 渲染分时行程表（按 日期 -> 开始时间 -> 结束时间 自动升序分组，向后兼容旧版 item.time 与旧币种）
            const tableWrap = document.getElementById('plannerScheduleTableWrap');
            if (tableWrap) {
                const sorted = this.sortPlannerItems(items);
                if (!sorted.length) {
                    tableWrap.innerHTML = `<div class="rounded-2xl glass-subtle py-12 text-center text-xs text-slate-400">暂无分时行程项。在上方填入日期、起止时间（从几点到几点）、交通起止地/酒店/景点地址、币种及花费点击「保存行程」，即可按时间自动排序并统一折算人民币统计！</div>`;
                } else {
                    const groups = new Map();
                    for (const it of sorted) {
                        const dKey = it.date || '待定日期';
                        if (!groups.has(dKey)) groups.set(dKey, []);
                        groups.get(dKey).push(it);
                    }
                    let dayIdx = 0;
                    const walkConnectors = (plan.walkConnectors && typeof plan.walkConnectors === 'object') ? plan.walkConnectors : {};
                    const getWalkEndpoint = (entry, role) => {
                        if (!entry) return '';
                        if (entry.cat === 'transport') {
                            return String((role === 'exit' ? entry.toPlace : entry.fromPlace) || '').trim();
                        }
                        return String(entry.detail || entry.title || '').trim();
                    };
                    tableWrap.innerHTML = [...groups.entries()].map(([dateKey, dayItems]) => {
                        dayIdx++;
                        const dayEstCny = dayItems.reduce((s, x) => s + CurrencyRateService.toCny(Number(x.estCost) || 0, x.currency || planCurCode), 0);
                        const dayActCny = dayItems.reduce((s, x) => s + CurrencyRateService.toCny(Number(x.actCost) || 0, x.currency || planCurCode), 0);
                        const rowsHtml = dayItems.map((it, idx) => {
                            const cm = this.getPlannerCategoryMeta(it.cat);
                            const bm = this.getPlannerBookStatusMeta(it.bookStatus);
                            const timeRange = this.formatPlannerTimeRange(it);
                            const isTransport = it.cat === 'transport';
                            const hasRoute = isTransport && (it.fromPlace || it.toPlace);
                            const itCur = CurrencyRateService.normalizeCode(it.currency || planCurCode);
                            const itSym = CurrencyRateService.getSymbol(itCur);
                            const estRaw = Number(it.estCost) || 0;
                            const actRaw = Number(it.actCost) || 0;
                            const estCny = CurrencyRateService.toCny(estRaw, itCur);
                            const actCny = CurrencyRateService.toCny(actRaw, itCur);
                            const fromQ = String(it.fromPlace || '').trim();
                            const toQ = String(it.toPlace || '').trim();
                            const detailPlaceQ = String(it.detail || '').trim();
                            const fallbackPlaceQ = !isTransport ? String(it.title || '').trim() : '';
                            const mainPlaceQ = detailPlaceQ || fallbackPlaceQ;
                            const showMainMapBtn = !isTransport && Boolean(mainPlaceQ);

                            const cardHtml = `<div class="rounded-xl p-2.5 bg-slate-950/45 border border-slate-700/45 hover:border-sky-400/40 transition grid grid-cols-1 lg:grid-cols-12 gap-2 items-center text-xs">
                                <div class="lg:col-span-3 flex items-center gap-2 min-w-0">
                                    <span class="font-mono font-bold text-amber-200 whitespace-nowrap shrink-0 text-[11px]">${this.escapeHtml(timeRange)}</span>
                                    <span class="px-2 py-0.5 rounded-lg text-[10px] font-semibold border ${cm.badgeCls} whitespace-nowrap shrink-0">${cm.emoji} ${cm.label}</span>
                                </div>
                                <div class="lg:col-span-4 min-w-0 space-y-1">
                                    <div class="flex items-center gap-1.5 min-w-0">
                                        <span class="font-bold text-slate-100 truncate">${this.escapeHtml(it.title)}${it.city ? ` <span class="text-sky-300 font-normal">· ${this.escapeHtml(it.city)}</span>` : ''}</span>
                                        ${showMainMapBtn ? `<button type="button" data-map-place="${this.escapeHtml(mainPlaceQ)}" data-map-label="${this.escapeHtml(mainPlaceQ)}" title="在高德地图 / Google Maps 搜索该地点" class="shrink-0 px-1.5 py-0.5 rounded-md bg-emerald-400/15 hover:bg-emerald-400/30 border border-emerald-300/30 text-emerald-200 text-[10px] transition"><i class="fa-solid fa-map-location-dot mr-0.5"></i>地图</button>` : ''}
                                    </div>
                                    ${hasRoute ? `<div class="flex flex-wrap items-center gap-1 text-[11px]">
                                        ${it.fromPlace ? `<button type="button" data-map-place="${this.escapeHtml(fromQ)}" data-map-label="${this.escapeHtml(fromQ)}" title="点击在高德/Google地图查看出发地" class="px-1.5 py-0.5 rounded-md bg-sky-400/15 hover:bg-sky-400/30 text-sky-200 border border-sky-400/25 truncate max-w-[160px] transition"><i class="fa-solid fa-location-dot mr-1 text-sky-300 text-[9px]"></i>${this.escapeHtml(it.fromPlace)}</button>` : '<span class="text-slate-400">待定</span>'}
                                        ${(it.fromPlace && it.toPlace)
                                            ? `<button type="button" data-map-route-from="${this.escapeHtml(fromQ)}" data-map-route-to="${this.escapeHtml(toQ)}" title="点击选择高德地图或 Google Maps 查看路线" class="px-1.5 py-0.5 rounded-md bg-amber-400/15 hover:bg-amber-400/30 text-amber-200 border border-amber-300/30 text-[10px] font-semibold transition"><i class="fa-solid fa-route mr-0.5"></i>路线</button>`
                                            : '<i class="fa-solid fa-arrow-right mx-0.5 text-[9px] text-sky-400"></i>'}
                                        ${it.toPlace ? `<button type="button" data-map-place="${this.escapeHtml(toQ)}" data-map-label="${this.escapeHtml(toQ)}" title="点击在高德/Google地图查看目的地" class="px-1.5 py-0.5 rounded-md bg-sky-400/15 hover:bg-sky-400/30 text-sky-200 border border-sky-400/25 truncate max-w-[160px] transition"><i class="fa-solid fa-flag-checkered mr-1 text-amber-300 text-[9px]"></i>${this.escapeHtml(it.toPlace)}</button>` : '<span class="text-slate-400">待定</span>'}
                                    </div>` : ''}
                                    ${it.detail ? (isTransport
                                        ? `<div class="text-[11px] text-slate-400 truncate flex items-center gap-1"><i class="fa-solid fa-ticket text-slate-500 shrink-0 text-[10px]"></i><span class="truncate">${this.escapeHtml(it.detail)}</span></div>`
                                        : `<button type="button" data-map-place="${this.escapeHtml(detailPlaceQ)}" data-map-label="${this.escapeHtml(detailPlaceQ)}" title="点击选择高德地图或 Google Maps 搜索此地址/地点" class="text-left text-[11px] text-slate-300 hover:text-sky-200 truncate max-w-full flex items-center gap-1 transition"><i class="fa-solid fa-location-dot text-sky-400/80 shrink-0 text-[10px]"></i><span class="truncate underline decoration-slate-600/60 hover:decoration-sky-400">${this.escapeHtml(it.detail)}</span></button>`) : ''}
                                </div>
                                <div class="lg:col-span-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                                    <button type="button" data-plan-item-cycle-status="${this.escapeHtml(it.id)}" title="点击切换预订进度状态" class="px-2 py-0.5 rounded-full text-[10px] font-semibold border ${bm.cls} transition hover:brightness-110">${bm.label}</button>
                                    ${it.channel ? `<span class="text-slate-400 truncate">${this.escapeHtml(it.channel)}</span>` : ''}
                                </div>
                                <div class="lg:col-span-2 font-mono text-[11px] text-right space-y-0.5">
                                    <div class="text-slate-300">预计 ${this.escapeHtml(itSym)}${estRaw.toLocaleString()}${itCur !== 'CNY' && estRaw > 0 ? ` <span class="text-slate-400 text-[10px]">(≈${this.formatCnyValue(estCny)})</span>` : ''}</div>
                                    <div class="${actRaw > 0 ? 'text-emerald-300 font-bold' : 'text-slate-500'}">实际 ${this.escapeHtml(itSym)}${actRaw.toLocaleString()}${itCur !== 'CNY' && actRaw > 0 ? ` <span class="text-emerald-300/80 text-[10px]">(≈${this.formatCnyValue(actCny)})</span>` : ''}</div>
                                    ${isPerPerson && travelers > 1 && (estCny > 0 || actCny > 0) ? `<div class="text-[10px] text-sky-300">人均 ${this.formatCnyValue((actCny > 0 ? actCny : estCny) / travelers)}</div>` : ''}
                                </div>
                                <div class="lg:col-span-1 flex items-center justify-end gap-1">
                                    <button type="button" data-plan-item-edit="${this.escapeHtml(it.id)}" class="w-7 h-7 rounded-lg bg-sky-400/15 hover:bg-sky-400/25 text-sky-200 flex items-center justify-center"><i class="fa-solid fa-pen text-[10px]"></i></button>
                                    <button type="button" data-plan-item-del="${this.escapeHtml(it.id)}" class="w-7 h-7 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 flex items-center justify-center"><i class="fa-solid fa-trash-can text-[10px]"></i></button>
                                </div>
                                ${it.note ? `<div class="lg:col-span-12 rounded-lg bg-slate-900/55 border border-slate-700/35 px-2.5 py-1.5 text-[11px] text-slate-200 whitespace-pre-wrap break-words leading-relaxed"><i class="fa-regular fa-note-sticky text-amber-300 mr-1.5"></i>${this.escapeHtml(it.note)}</div>` : ''}
                            </div>`;

                            if (idx >= dayItems.length - 1) return cardHtml;
                            const nextIt = dayItems[idx + 1];
                            const fromPt = getWalkEndpoint(it, 'exit');
                            const toPt = getWalkEndpoint(nextIt, 'enter');
                            const pairKey = `${it.id}__${nextIt.id}`;
                            const walkVal = walkConnectors[pairKey] ?? '';
                            const connectorHtml = `<div class="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 ml-3 sm:ml-6 rounded-xl border border-dashed border-emerald-400/30 bg-emerald-500/[0.06] text-[11px]">
                                <button type="button" data-map-walk-from="${this.escapeHtml(fromPt)}" data-map-walk-to="${this.escapeHtml(toPt)}" title="点击选择高德地图或 Google Maps 步行导航路线" class="min-w-0 flex-1 text-left flex items-center gap-1.5 text-emerald-200 hover:text-emerald-100 transition group">
                                    <i class="fa-solid fa-person-walking text-emerald-300 shrink-0"></i>
                                    <span class="truncate">从 <span class="font-semibold text-sky-200 underline decoration-emerald-400/40 group-hover:decoration-emerald-300">${this.escapeHtml(fromPt || '上一地点(未填)')}</span> 到 <span class="font-semibold text-amber-200 underline decoration-emerald-400/40 group-hover:decoration-emerald-300">${this.escapeHtml(toPt || '下一地点(未填)')}</span> 需步行约</span>
                                    <i class="fa-solid fa-route text-[10px] text-emerald-300/80 shrink-0"></i>
                                </button>
                                <div class="shrink-0 flex items-center gap-1">
                                    <input type="number" min="0" max="999" step="1" data-walk-pair="${this.escapeHtml(pairKey)}" value="${walkVal === '' ? '' : this.escapeHtml(String(walkVal))}" placeholder="?" aria-label="步行约多少分钟" class="w-12 px-1.5 py-0.5 rounded-lg bg-slate-950/80 border border-emerald-400/40 text-emerald-200 font-mono font-bold text-center text-[11px] focus:outline-none focus:border-emerald-300">
                                    <span class="text-slate-300">分钟</span>
                                </div>
                            </div>`;
                            return cardHtml + connectorHtml;
                        }).join('');
                        return `<div class="glass-subtle rounded-2xl p-2.5 space-y-1.5">
                            <div class="flex flex-wrap items-center justify-between gap-2 text-xs px-1">
                                <span class="font-extrabold text-sky-200"><i class="fa-regular fa-calendar mr-1.5 text-amber-300"></i>Day ${dayIdx} · ${this.escapeHtml(dateKey)}</span>
                                <span class="font-mono text-[11px] text-slate-300">当日${isPerPerson ? '人均' : '折合'}预计 ${this.formatCnyValue(dayEstCny / divisor)} · 实际 ${this.formatCnyValue(dayActCny / divisor)}</span>
                            </div>
                            <div class="space-y-1.5">${rowsHtml}</div>
                        </div>`;
                    }).join('');
                }
            }

            // 渲染待办、证件签证预警、行李清单
            this.renderPlannerChecklists(plan);
        },

        openMapLaunchPicker(opts = {}) {
            const modal = document.getElementById('mapLaunchPickerModal');
            if (!modal) return;
            const titleEl = document.getElementById('mapLaunchPickerTitle');
            const subEl = document.getElementById('mapLaunchPickerSubtitle');
            const boxEl = document.getElementById('mapLaunchPickerQueryBox');
            const actEl = document.getElementById('mapLaunchPickerActions');
            const isRoute = opts.mode === 'route' && opts.from && opts.to;

            const buildPlaceLinks = (q) => ({
                amap: `https://www.amap.com/search?query=${encodeURIComponent(q)}`,
                google: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`
            });

            if (isRoute) {
                const fromQ = String(opts.from).trim();
                const toQ = String(opts.to).trim();
                const isWalking = opts.travelMode === 'walking';
                const amapRoute = `https://www.amap.com/dir?from[name]=${encodeURIComponent(fromQ)}&to[name]=${encodeURIComponent(toQ)}&type=${isWalking ? 2 : 1}`;
                const googleRoute = `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(fromQ)}&destination=${encodeURIComponent(toQ)}${isWalking ? '&travelmode=walking' : ''}`;
                const fromLinks = buildPlaceLinks(fromQ);
                const toLinks = buildPlaceLinks(toQ);
                if (subEl) subEl.textContent = isWalking ? 'EXTERNAL WALKING NAVIGATION' : 'EXTERNAL ROUTE NAVIGATION';
                if (titleEl) titleEl.textContent = isWalking ? '选择地图网页版查看步行路线' : '选择地图网页版查看交通路线';
                if (boxEl) {
                    boxEl.innerHTML = `<div class="text-slate-400 text-[10px] mb-1">${isWalking ? '步行起点 → 步行终点' : '出发地 → 目的地'}</div>
                        <div class="font-bold text-sky-200">${this.escapeHtml(fromQ)} <i class="fa-solid fa-arrow-right mx-1.5 text-amber-300"></i> ${this.escapeHtml(toQ)}</div>`;
                }
                if (actEl) {
                    actEl.innerHTML = `
                        <a href="${amapRoute}" target="_blank" rel="noopener noreferrer" class="w-full py-2.5 px-3.5 rounded-2xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-sky-100 font-bold flex items-center justify-between transition">
                            <span><i class="fa-solid ${isWalking ? 'fa-person-walking' : 'fa-route'} mr-2 text-sky-300"></i>高德地图网页版 · ${isWalking ? '自动规划步行路线' : '自动规划路线'}</span>
                            <i class="fa-solid fa-arrow-up-right-from-square text-[11px] opacity-80"></i>
                        </a>
                        <a href="${googleRoute}" target="_blank" rel="noopener noreferrer" class="w-full py-2.5 px-3.5 rounded-2xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-100 font-bold flex items-center justify-between transition">
                            <span><i class="fa-solid ${isWalking ? 'fa-person-walking' : 'fa-earth-americas'} mr-2 text-emerald-300"></i>Google Maps 网页版 · ${isWalking ? '自动规划步行路线' : '自动规划路线'}</span>
                            <i class="fa-solid fa-arrow-up-right-from-square text-[11px] opacity-80"></i>
                        </a>
                        <div class="grid grid-cols-2 gap-1.5 pt-2 border-t border-slate-700/50 text-[11px]">
                            <a href="${fromLinks.amap}" target="_blank" rel="noopener noreferrer" class="py-1.5 px-2.5 rounded-xl glass-subtle hover:bg-white/10 text-slate-200 text-center truncate">高德搜起点</a>
                            <a href="${fromLinks.google}" target="_blank" rel="noopener noreferrer" class="py-1.5 px-2.5 rounded-xl glass-subtle hover:bg-white/10 text-slate-200 text-center truncate">Google搜起点</a>
                            <a href="${toLinks.amap}" target="_blank" rel="noopener noreferrer" class="py-1.5 px-2.5 rounded-xl glass-subtle hover:bg-white/10 text-slate-200 text-center truncate">高德搜终点</a>
                            <a href="${toLinks.google}" target="_blank" rel="noopener noreferrer" class="py-1.5 px-2.5 rounded-xl glass-subtle hover:bg-white/10 text-slate-200 text-center truncate">Google搜终点</a>
                        </div>`;
                }
            } else {
                const q = String(opts.query || opts.label || '').trim();
                const links = buildPlaceLinks(q);
                if (subEl) subEl.textContent = 'EXTERNAL MAP SEARCH';
                if (titleEl) titleEl.textContent = '选择地图平台自动搜索地点';
                if (boxEl) {
                    boxEl.innerHTML = `<div class="text-slate-400 text-[10px] mb-1">将自动带入搜索关键词</div>
                        <div class="font-bold text-amber-200">${this.escapeHtml(q || '未指定地点')}</div>`;
                }
                if (actEl) {
                    actEl.innerHTML = `
                        <a href="${links.amap}" target="_blank" rel="noopener noreferrer" class="w-full py-2.5 px-3.5 rounded-2xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-sky-100 font-bold flex items-center justify-between transition">
                            <span><i class="fa-solid fa-location-dot mr-2 text-sky-300"></i>高德地图网页版 · 自动搜索呈现</span>
                            <i class="fa-solid fa-arrow-up-right-from-square text-[11px] opacity-80"></i>
                        </a>
                        <a href="${links.google}" target="_blank" rel="noopener noreferrer" class="w-full py-2.5 px-3.5 rounded-2xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-100 font-bold flex items-center justify-between transition">
                            <span><i class="fa-solid fa-earth-americas mr-2 text-emerald-300"></i>Google Maps 网页版 · 自动搜索呈现</span>
                            <i class="fa-solid fa-arrow-up-right-from-square text-[11px] opacity-80"></i>
                        </a>`;
                }
            }
            this.pushSubModalReturn('mapLaunchPickerModal', 'tripPlannerBudgetModal', false);
            modal.classList.remove('hidden');
        },

        renderPlannerChecklists(plan) {
            const todos = Array.isArray(plan.todos) ? plan.todos : [];
            const docs = Array.isArray(plan.docs) ? plan.docs : [];
            const packing = Array.isArray(plan.packing) ? plan.packing : [];

            const todoProg = document.getElementById('plannerTodoProgress');
            if (todoProg) todoProg.textContent = `${todos.filter(x => x.done).length}/${todos.length}`;
            const todoEl = document.getElementById('plannerTodosList');
            if (todoEl) {
                todoEl.innerHTML = todos.length ? todos.map(t => `
                    <div class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-slate-950/45 border border-slate-700/45">
                        <button type="button" data-chk-list="todos" data-chk-toggle="${this.escapeHtml(t.id)}" class="flex items-center gap-2 text-left min-w-0 flex-1">
                            <i class="fa-regular ${t.done ? 'fa-square-check text-emerald-400' : 'fa-square text-slate-400'}"></i>
                            <span class="truncate ${t.done ? 'line-through text-slate-500' : 'text-slate-200'}">${this.escapeHtml(t.text)}</span>
                        </button>
                        <button type="button" data-chk-list="todos" data-chk-del="${this.escapeHtml(t.id)}" class="text-slate-500 hover:text-rose-300"><i class="fa-solid fa-xmark"></i></button>
                    </div>`).join('') : '<div class="text-slate-500 py-3 text-center">暂无待办事项</div>';
            }

            const refDateStr = plan.startDate || GeoUtils.getLocalDateStr();
            const refMs = new Date(refDateStr).getTime() || Date.now();
            const docsEl = document.getElementById('plannerDocsList');
            if (docsEl) {
                docsEl.innerHTML = docs.length ? docs.map(d => {
                    const daysLeft = d.expiry ? Math.ceil((new Date(d.expiry).getTime() - refMs) / 86400000) : null;
                    let badge = '<span class="text-slate-400">未设到期日</span>';
                    if (daysLeft !== null && Number.isFinite(daysLeft)) {
                        if (daysLeft < 0) badge = `<span class="px-2 py-0.5 rounded-full bg-rose-500/25 text-rose-200 text-[10px] font-bold">已过期 ${Math.abs(daysLeft)} 天</span>`;
                        else if (daysLeft < 180) badge = `<span class="px-2 py-0.5 rounded-full bg-amber-400/25 text-amber-200 text-[10px] font-bold">⚠️ 距出发仅剩 ${daysLeft} 天</span>`;
                        else badge = `<span class="px-2 py-0.5 rounded-full bg-emerald-400/20 text-emerald-200 text-[10px]">有效 · 剩 ${daysLeft} 天</span>`;
                    }
                    return `<div class="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-slate-950/45 border border-slate-700/45">
                        <div class="min-w-0">
                            <div class="font-semibold text-slate-200 truncate">${this.escapeHtml(d.name)}</div>
                            <div class="text-[10px] text-slate-400 font-mono">到期日：${this.escapeHtml(d.expiry || '--')}</div>
                        </div>
                        <div class="flex items-center gap-1.5 shrink-0">${badge}<button type="button" data-chk-list="docs" data-chk-del="${this.escapeHtml(d.id)}" class="text-slate-500 hover:text-rose-300 ml-1"><i class="fa-solid fa-xmark"></i></button></div>
                    </div>`;
                }).join('') : '<div class="text-slate-500 py-3 text-center">添加护照或签证到期日，自动核验距出发日是否满足 180 天有效期</div>';
            }

            const packProg = document.getElementById('plannerPackingProgress');
            if (packProg) packProg.textContent = `${packing.filter(x => x.done).length}/${packing.length}`;
            const packEl = document.getElementById('plannerPackingList');
            if (packEl) {
                packEl.innerHTML = packing.length ? packing.map(p => `
                    <div class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-slate-950/45 border border-slate-700/45">
                        <button type="button" data-chk-list="packing" data-chk-toggle="${this.escapeHtml(p.id)}" class="flex items-center gap-2 text-left min-w-0 flex-1">
                            <i class="fa-regular ${p.done ? 'fa-square-check text-emerald-400' : 'fa-square text-slate-400'}"></i>
                            <span class="truncate ${p.done ? 'line-through text-slate-500' : 'text-slate-200'}">${this.escapeHtml(p.text)}</span>
                        </button>
                        <button type="button" data-chk-list="packing" data-chk-del="${this.escapeHtml(p.id)}" class="text-slate-500 hover:text-rose-300"><i class="fa-solid fa-xmark"></i></button>
                    </div>`).join('') : '<div class="text-slate-500 py-3 text-center">可点击上方模板一键生成打包清单</div>';
            }
        },

        getPlannerItemTimes(it) {
            const startTime = String(it?.startTime ?? it?.time ?? '').trim();
            const endTime = String(it?.endTime ?? '').trim();
            return { startTime, endTime };
        },

        formatPlannerTimeRange(it) {
            const { startTime, endTime } = this.getPlannerItemTimes(it);
            if (startTime && endTime) {
                return endTime < startTime ? `${startTime} – ${endTime}(+1天)` : `${startTime} – ${endTime}`;
            }
            if (startTime) return startTime;
            if (endTime) return `~ ${endTime}`;
            return '--:--';
        },

        sortPlannerItems(items) {
            return (Array.isArray(items) ? items : []).slice().sort((a, b) => {
                const da = String(a?.date || '9999-99-99');
                const db = String(b?.date || '9999-99-99');
                if (da !== db) return da.localeCompare(db);
                const ta = this.getPlannerItemTimes(a);
                const tb = this.getPlannerItemTimes(b);
                const sa = ta.startTime || '99:99';
                const sb = tb.startTime || '99:99';
                if (sa !== sb) return sa.localeCompare(sb);
                const ea = ta.endTime || '99:99';
                const eb = tb.endTime || '99:99';
                return ea.localeCompare(eb);
            });
        },

        syncPlannerTransportFields() {
            const cat = document.getElementById('planItemCat')?.value || 'transport';
            const isTransport = cat === 'transport';
            document.getElementById('planTransportRouteRow')?.classList.toggle('hidden', !isTransport);
            document.getElementById('planItemTransportSelect')?.classList.toggle('hidden', !isTransport);
            document.getElementById('planItemTitle')?.classList.toggle('hidden', isTransport);
            const detailEl = document.getElementById('planItemDetail');
            if (detailEl) {
                detailEl.placeholder = isTransport
                    ? '航班号/车次/座位号/航站楼（如 MU279 · 32A · T2）'
                    : (cat === 'hotel' ? '酒店名称/房型/具体街道地址' : '详细地址 / 预约场次 / 门票说明');
            }
        },

        resetPlannerRowForm() {
            this._editingPlanItemId = '';
            const plan = this.getActiveTravelPlan();
            document.getElementById('planItemCat').value = 'transport';
            document.getElementById('planItemDate').value = plan?.startDate || GeoUtils.getLocalDateStr();
            document.getElementById('planItemStartTime').value = '09:00';
            document.getElementById('planItemEndTime').value = '';
            const trSel = document.getElementById('planItemTransportSelect');
            if (trSel) {
                trSel.querySelectorAll('option[data-legacy-title="1"]').forEach(op => op.remove());
                trSel.value = '✈️ 飞机';
            }
            document.getElementById('planItemTitle').value = '';
            document.getElementById('planItemCity').value = '';
            document.getElementById('planItemFrom').value = '';
            document.getElementById('planItemTo').value = '';
            document.getElementById('planItemDetail').value = '';
            document.getElementById('planItemChannel').value = '';
            document.getElementById('planItemBookStatus').value = 'pending';
            const curEl = document.getElementById('planItemCurrency');
            if (curEl) curEl.value = CurrencyRateService.normalizeCode(plan?.currency || 'CNY');
            document.getElementById('planItemEstCost').value = '';
            document.getElementById('planItemActCost').value = '';
            document.getElementById('planItemNote').value = '';
            document.getElementById('plannerRowFormTitle').innerHTML = '<i class="fa-solid fa-plus-circle mr-1"></i>添加具体行程安排（起止时间段自动排序 · 支持多币种实时转人民币 · 地点可点击跳高德/Google地图）';
            document.getElementById('btnCancelPlannerRowEdit')?.classList.add('hidden');
            this.syncPlannerTransportFields();
        },

        startEditPlannerItem(itemId) {
            const plan = this.getActiveTravelPlan();
            const it = plan?.items?.find(x => x.id === itemId);
            if (!it) return;
            this._editingPlanItemId = itemId;
            const { startTime, endTime } = this.getPlannerItemTimes(it);
            const cat = it.cat || 'sight';
            document.getElementById('planItemCat').value = cat;
            document.getElementById('planItemDate').value = it.date || '';
            document.getElementById('planItemStartTime').value = startTime;
            document.getElementById('planItemEndTime').value = endTime;
            const trSel = document.getElementById('planItemTransportSelect');
            if (trSel) {
                trSel.querySelectorAll('option[data-legacy-title="1"]').forEach(op => op.remove());
                if (cat === 'transport') {
                    const tVal = String(it.title || '').trim() || '✈️ 飞机';
                    const hasOpt = [...trSel.options].some(op => op.value === tVal);
                    if (!hasOpt) {
                        const opt = document.createElement('option');
                        opt.value = tVal;
                        opt.textContent = tVal;
                        opt.dataset.legacyTitle = '1';
                        trSel.appendChild(opt);
                    }
                    trSel.value = tVal;
                } else {
                    trSel.value = '✈️ 飞机';
                }
            }
            document.getElementById('planItemTitle').value = it.title || '';
            document.getElementById('planItemCity').value = it.city || '';
            document.getElementById('planItemFrom').value = it.fromPlace || '';
            document.getElementById('planItemTo').value = it.toPlace || '';
            document.getElementById('planItemDetail').value = it.detail || '';
            document.getElementById('planItemChannel').value = it.channel || '';
            document.getElementById('planItemBookStatus').value = it.bookStatus || 'pending';
            const curEl = document.getElementById('planItemCurrency');
            if (curEl) curEl.value = CurrencyRateService.normalizeCode(it.currency || plan.currency || 'CNY');
            document.getElementById('planItemEstCost').value = it.estCost || '';
            document.getElementById('planItemActCost').value = it.actCost || '';
            document.getElementById('planItemNote').value = it.note || '';
            document.getElementById('plannerRowFormTitle').innerHTML = '<i class="fa-solid fa-pen-to-square mr-1"></i>正在编辑行程条目';
            document.getElementById('btnCancelPlannerRowEdit')?.classList.remove('hidden');
            document.getElementById('plannerRowFormFields')?.classList.remove('hidden');
            const togBtn = document.getElementById('btnTogglePlannerForm');
            if (togBtn) togBtn.textContent = '收起录入区';
            this.syncPlannerTransportFields();
        },

        savePlannerScheduleItem() {
            const plan = this.getActiveTravelPlan();
            if (!plan) return;
            const cat = document.getElementById('planItemCat').value || 'sight';
            const title = cat === 'transport'
                ? (document.getElementById('planItemTransportSelect')?.value || '✈️ 飞机')
                : document.getElementById('planItemTitle').value.trim();
            if (!title) {
                this.showToast('请填写行程事项名称', 'warning');
                return;
            }
            const startTime = document.getElementById('planItemStartTime').value || '';
            const endTime = document.getElementById('planItemEndTime').value || '';
            const fromPlace = cat === 'transport' ? (document.getElementById('planItemFrom').value.trim()) : '';
            const toPlace = cat === 'transport' ? (document.getElementById('planItemTo').value.trim()) : '';
            const currency = CurrencyRateService.normalizeCode(document.getElementById('planItemCurrency')?.value || plan.currency || 'CNY');
            const row = {
                id: this._editingPlanItemId || ('pi_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6)),
                cat,
                date: document.getElementById('planItemDate').value || plan.startDate || GeoUtils.getLocalDateStr(),
                startTime,
                endTime,
                time: startTime,
                fromPlace,
                toPlace,
                title,
                city: document.getElementById('planItemCity').value.trim(),
                detail: document.getElementById('planItemDetail').value.trim(),
                channel: document.getElementById('planItemChannel').value.trim(),
                bookStatus: document.getElementById('planItemBookStatus').value || 'pending',
                currency,
                estCost: Math.max(0, Number(document.getElementById('planItemEstCost').value) || 0),
                actCost: Math.max(0, Number(document.getElementById('planItemActCost').value) || 0),
                note: document.getElementById('planItemNote').value.trim()
            };
            UndoManager.record('保存计划表行程条目');
            plan.items = Array.isArray(plan.items) ? plan.items : [];
            if (this._editingPlanItemId) {
                const idx = plan.items.findIndex(x => x.id === this._editingPlanItemId);
                if (idx >= 0) plan.items[idx] = row;
            } else {
                plan.items.push(row);
            }
            AppState.markDirty();
            this.resetPlannerRowForm();
            this.renderTripPlannerModal();
            if (startTime && endTime && endTime < startTime) {
                this.showToast('已保存（结束时间早于开始时间，已自动标注为次日 +1天）', 'info', { undo: true });
            } else {
                this.showToast('已保存行程条目并按时间自动排序', 'success', { undo: true });
            }
        },

        cyclePlannerItemStatus(itemId) {
            const plan = this.getActiveTravelPlan();
            const it = plan?.items?.find(x => x.id === itemId);
            if (!it) return;
            const order = ['pending', 'booked', 'ticketed', 'done'];
            it.bookStatus = order[(order.indexOf(it.bookStatus) + 1) % order.length];
            AppState.markDirty();
            this.renderTripPlannerModal();
        },

        deletePlannerItem(itemId) {
            const plan = this.getActiveTravelPlan();
            if (!plan || !Array.isArray(plan.items)) return;
            UndoManager.record('删除计划表行程条目');
            plan.items = plan.items.filter(x => x.id !== itemId);
            AppState.markDirty();
            this.renderTripPlannerModal();
        },

        addPlannerChecklistEntry(listKey) {
            const plan = this.getActiveTravelPlan();
            if (!plan) return;
            const inpId = listKey === 'todos' ? 'plannerTodoInput' : 'plannerPackInput';
            const inp = document.getElementById(inpId);
            const text = inp?.value.trim() || '';
            if (!text) return;
            plan[listKey] = Array.isArray(plan[listKey]) ? plan[listKey] : [];
            plan[listKey].push({ id: `${listKey}_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`, text, done: false });
            inp.value = '';
            AppState.markDirty();
            this.renderPlannerChecklists(plan);
        },

        addPlannerDocEntry() {
            const plan = this.getActiveTravelPlan();
            if (!plan) return;
            const nameEl = document.getElementById('plannerDocNameInput');
            const expEl = document.getElementById('plannerDocExpiryInput');
            const name = nameEl?.value.trim() || '';
            if (!name) {
                this.showToast('请输入证件或签证名称', 'warning');
                return;
            }
            plan.docs = Array.isArray(plan.docs) ? plan.docs : [];
            plan.docs.push({ id: 'doc_' + Date.now(), name, expiry: expEl?.value || '' });
            nameEl.value = '';
            AppState.markDirty();
            this.renderPlannerChecklists(plan);
        },

        applyPlannerPackingTemplate(tpl) {
            const plan = this.getActiveTravelPlan();
            if (!plan) return;
            const templates = {
                universal_full: [
                    '[证件财物] 身份证原件（国内/乘机/高铁必备）',
                    '[证件财物] 护照原件 & 有效签证页（确认有效期 ≥ 6 个月）',
                    '[证件财物] 驾照原件 & 国际驾照翻译认证件（自驾备用）',
                    '[证件财物] 机票/酒店/保险电子单据备份（手机离线+纸质）',
                    '[证件财物] 证件防水保护套 & 紧急联系人/使领馆信息卡',
                    '[证件财物] 少量当地现金/零钱包 & Visa/Master/银联卡',
                    '[数码电器] 手机 & 快充头 & 多条备用充电线（Type-C/Lightning）',
                    '[数码电器] 充电宝（≤20000mAh / ≤100Wh，务必随身登机勿托运）',
                    '[数码电器] 全球多国万能转换插头 & 便携多孔排插',
                    '[数码电器] 境外流量卡 / eSIM / 随身WiFi & 取卡针',
                    '[数码电器] 降噪耳机 / 有线耳机（机上娱乐备用）',
                    '[数码电器] 相机 / 运动相机 / 备用电池 & 储存卡',
                    '[数码电器] 离线地图 / 翻译App提前下载数据包',
                    '[衣物鞋袜] 贴身内衣裤 & 袜子（按天数 +1~2 套备换 / 一次性备品）',
                    '[衣物鞋袜] 轻便舒适久走运动鞋 & 备换鞋',
                    '[衣物鞋袜] 睡衣 / 家居服 & 一次性便携/折叠拖鞋',
                    '[衣物鞋袜] 外套（防风/保暖按目的地温差准备）',
                    '[衣物鞋袜] 防晒衣 / 遮阳帽 / 偏光太阳镜',
                    '[衣物鞋袜] 折叠晴雨伞 / 轻便雨衣（恶劣天气应急）',
                    '[衣物鞋袜] 衣物压缩收纳袋 & 脏衣防水分隔袋',
                    '[衣物鞋袜] 随身轻量双肩包 / 斜挎包（日常游玩背负）',
                    '[洗漱护肤] 便携牙刷 / 牙膏 / 漱口水 / 牙线',
                    '[洗漱护肤] 洗面奶 / 卸妆 / 水乳精华面霜（随身单瓶 ≤100ml）',
                    '[洗漱护肤] 洗发水 / 沐浴露旅行装 & 一次性压缩浴巾/洗脸巾',
                    '[洗漱护肤] 高倍防晒霜 / 晒后修复 / 润唇膏 / 护手霜',
                    '[洗漱护肤] 剃须刀 / 梳子 / 皮筋发夹 / 隐形眼镜及护理液',
                    '[洗漱护肤] 湿巾 / 消毒酒精棉片 / 随身面巾纸 / 棉签',
                    '[洗漱护肤] 便携洗衣液小袋 / 肥皂片（长途手洗贴身衣物）',
                    '[常备药品] 感冒退烧药（布洛芬/对乙酰氨基酚）',
                    '[常备药品] 肠胃药（蒙脱石散/益生菌/健胃消食片）',
                    '[常备药品] 晕车晕船贴 / 过敏药（氯雷他定）',
                    '[常备药品] 创可贴 / 碘伏棉签 / 驱蚊止痒膏 / 眼药水',
                    '[常备药品] 体温计（电子）& 肌肉酸痛贴膏（暴走放松）',
                    '[常备药品] 个人慢性病处方药（附英文药名说明随身携带）',
                    '[旅途舒适] U型护颈枕 / 遮光眼罩 / 蒸汽眼罩 / 降噪耳塞',
                    '[旅途舒适] 便携保温杯 / 折叠水壶（过安检前倒空，候机接水）',
                    '[旅途舒适] 一次性马桶垫 / 一次性床单被罩（按需）',
                    '[旅途舒适] 便携晾衣绳 & 折叠衣架（酒店晾晒）',
                    '[旅途舒适] 少量补充能量零食 / 糖果（延误或低血糖应急）',
                    '[应急杂物] 黑色签字笔（填写出入境卡/海关申报单必备）',
                    '[应急杂物] 行李箱密码锁/TSA海关锁 & 行李箱加固绑带',
                    '[应急杂物] 醒目行李牌 / 防丢器（AirTag等）',
                    '[应急杂物] 便携行李称重器（防返程购物超重）',
                    '[应急杂物] 可折叠大容量购物托特袋（买手信扩展装）',
                    '[应急杂物] 密封自封袋 / 食品保鲜袋若干（装液体/湿物防漏）',
                    '[应急杂物] 一次性口罩若干（机舱/人流密集备用）',
                    '[应急杂物] 迷你针线包 / 备用纽扣 & 指甲剪（须托运）',
                    '[应急杂物] 电子秤备用电池 / 便携小手电或手机挂绳',
                    '[出行确认] 核对出发前门窗水电关闭、宠物/绿植照看安排',
                    '[出行确认] 确认值机时间、航站楼及机场往返接驳方式'
                ],
                intl: [
                    '[出境核心] 护照原件（有效期 ≥ 6 个月）& 签证页/电子签打印件',
                    '[出境核心] 机票行程单 / 酒店预订单 / 境外旅行保险保单',
                    '[出境核心] 国际漫游流量包 / 当地SIM卡 / eSIM & 取卡针',
                    '[出境核心] 多国万能转换插头 & 便携插线板',
                    '[出境核心] 外币现金（提前兑换小额零钱）& Visa/Master 芯片信用卡',
                    '[出境核心] 黑色水笔（填写入境申报卡）& 护照首页复印件/电子扫描件',
                    '[出境核心] 境外紧急联络电话与使领馆领保电话备份',
                    '[出境核心] 常用肠胃/感冒/过敏应急药包（避免违禁成分）'
                ],
                domestic_light: [
                    '[国内短途] 身份证原件（高铁/酒店/景区核验）& 学生/优惠证件',
                    '[国内短途] 手机、快充头、数据线 & 随身充电宝',
                    '[国内短途] 换洗衣物 & 轻便舒适步行鞋',
                    '[国内短途] 便携洗漱包、护肤小样、防晒 & 晴雨伞',
                    '[国内短途] 耳机、纸巾湿巾、创可贴与少量应急药品',
                    '[国内短途] 水杯 & 折叠环保购物袋'
                ],
                winter: [
                    '[冬季防寒] 防风防水羽绒服 / 三合一冲锋衣',
                    '[冬季防寒] 保暖速干打底内衣（发热内衣/美丽诺羊毛）',
                    '[冬季防寒] 抓绒衣/羊绒中层 & 防风加绒长裤',
                    '[冬季防寒] 厚羊毛袜（多双防湿冷）& 防水防滑雪地靴',
                    '[冬季防寒] 便携防滑冰爪（积雪结冰路面必备）',
                    '[冬季防寒] 触屏防风保暖手套、护耳针织帽、围巾/面罩',
                    '[冬季防寒] 暖宝宝贴（贴身+足底贴）& 高保湿面霜/润唇膏',
                    '[冬季防寒] 墨镜/雪镜（防雪盲）& 保温随行水杯'
                ],
                island: [
                    '[海岛邮轮] 高倍防水防晒霜（珊瑚友好型）& 晒后修复芦荟胶',
                    '[海岛邮轮] 泳衣 / 长袖水母防晒服 / 沙滩裤 & 溯溪涉水鞋',
                    '[海岛邮轮] 偏光太阳镜、宽檐防晒帽 & 防晒冰袖',
                    '[海岛邮轮] 手机防水挂绳袋、防水干衣袋 & 便携速干大浴巾',
                    '[海岛邮轮] 浮潜呼吸管面镜 / 防雾喷雾 & 耳塞',
                    '[海岛邮轮] 晕船贴 / 晕船药（邮轮与跳岛出海必备）',
                    '[海岛邮轮] 强效热带驱蚊喷雾 & 止痒药膏',
                    '[海岛邮轮] 船上正装1套 & 挂绳卡套（邮轮房卡随身挂）'
                ],
                roadtrip_photo: [
                    '[自驾摄影] 驾驶证原件 + 国际驾照/翻译件 & 车载手机支架',
                    '[自驾摄影] 车载多口快充头（点烟器）& 偏光驾驶太阳镜',
                    '[自驾摄影] 相机机身、主力镜头、备用电池 & 多张高速SD卡/读卡器',
                    '[自驾摄影] 轻便三脚架、ND/CPL滤镜 & 镜头清洁气吹/擦拭布',
                    '[自驾摄影] 无人机（确认当地禁飞与报备政策）& 备用桨叶',
                    '[自驾摄影] 户外轻量双肩背包、折叠水袋 & 急救应急包'
                ]
            };
            const list = templates[tpl] || [];
            plan.packing = Array.isArray(plan.packing) ? plan.packing : [];
            const exist = new Set(plan.packing.map(x => x.text));
            let added = 0;
            for (const text of list) {
                if (!exist.has(text)) {
                    plan.packing.push({ id: 'pk_' + Date.now() + '_' + added, text, done: false });
                    added++;
                }
            }
            if (added > 0) {
                AppState.markDirty();
                this.renderPlannerChecklists(plan);
                this.showToast(`已载入 ${added} 项实用出行打包物品`, 'success');
            } else {
                this.showToast('该模板物品已全部在您的清单中', 'info');
            }
        },

        togglePlannerChecklistItem(listKey, id) {
            const plan = this.getActiveTravelPlan();
            const arr = plan?.[listKey];
            const item = Array.isArray(arr) ? arr.find(x => x.id === id) : null;
            if (!item) return;
            item.done = !item.done;
            AppState.markDirty();
            this.renderPlannerChecklists(plan);
        },

        deletePlannerChecklistItem(listKey, id) {
            const plan = this.getActiveTravelPlan();
            if (!plan || !Array.isArray(plan[listKey])) return;
            plan[listKey] = plan[listKey].filter(x => x.id !== id);
            AppState.markDirty();
            this.renderPlannerChecklists(plan);
        },

        exportActivePlanCsv() {
            const plan = this.getActiveTravelPlan();
            if (!plan) return;
            const travelers = Math.max(1, Math.round(Number(plan.travelers) || 1));
            const planCurCode = CurrencyRateService.normalizeCode(plan.currency || 'CNY');
            const headers = ['日期','开始时间','结束时间','类别','行程事项','出发地','目的地','城市','交通/航班座位/酒店/地址','预订渠道','预订状态','原币种','原币种预计','原币种实际','折合人民币预计(CNY)','折合人民币实际(CNY)','人数','人均实际(CNY)','备注'];
            const esc = v => {
                const s = String(v ?? '');
                return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
            };
            const sorted = this.sortPlannerItems(plan.items || []);
            const rows = [headers.join(',')];
            for (const it of sorted) {
                const cm = this.getPlannerCategoryMeta(it.cat);
                const bm = this.getPlannerBookStatusMeta(it.bookStatus);
                const { startTime, endTime } = this.getPlannerItemTimes(it);
                const itCur = CurrencyRateService.normalizeCode(it.currency || planCurCode);
                const estRaw = Number(it.estCost) || 0;
                const actRaw = Number(it.actCost) || 0;
                const estCny = Number(CurrencyRateService.toCny(estRaw, itCur).toFixed(2));
                const actCny = Number(CurrencyRateService.toCny(actRaw, itCur).toFixed(2));
                const perCny = Number(((actCny > 0 ? actCny : estCny) / travelers).toFixed(2));
                rows.push([
                    it.date, startTime, endTime, cm.label, it.title, it.fromPlace || '', it.toPlace || '', it.city, it.detail, it.channel, bm.label,
                    itCur, estRaw, actRaw, estCny, actCny, travelers, perCny, it.note
                ].map(esc).join(','));
            }
            const blob = new Blob(['\ufeff' + rows.join('\r\n')], { type: 'text/csv;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = `星迹旅行计划表_${plan.title}_${GeoUtils.getLocalDateStr()}.csv`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            setTimeout(() => URL.revokeObjectURL(url), 5000);
            this.showToast('已导出旅行计划与人民币换算预算 CSV 表格', 'success');
        },

        exportActivePlanLongImage() {
            const plan = this.getActiveTravelPlan();
            if (!plan) return;
            const travelers = Math.max(1, Math.round(Number(plan.travelers) || 1));
            const isPerPerson = plan.costViewMode === 'perPerson';
            const divisor = isPerPerson ? travelers : 1;
            const planCurCode = CurrencyRateService.normalizeCode(plan.currency || 'CNY');
            const items = this.sortPlannerItems(plan.items || []);
            const rowH = 88;
            const W = 1260;
            const H = Math.max(580, 270 + Math.max(1, items.length) * (rowH + 10) + 80);
            const { canvas, ctx } = this._createHdPosterCanvas(W, H);

            ctx.fillStyle = '#38bdf8';
            ctx.font = 'bold 13px "Noto Sans SC", sans-serif';
            ctx.fillText('STARPATH · MASTER TRAVEL PLAN & BUDGET SHEET (CNY)', 48, 48);
            ctx.fillStyle = '#f8fafc';
            ctx.font = 'bold 30px "Noto Sans SC", sans-serif';
            ctx.fillText(this._fitCanvasText(ctx, plan.title, W - 96), 48, 88);
            ctx.fillStyle = '#94a3b8';
            ctx.font = '14px "Noto Sans SC", sans-serif';
            ctx.fillText(`起止日期：${plan.startDate || '--'} ~ ${plan.endDate || '--'}   |   目的地：${plan.citiesText || '自由规划'}   |   同行 ${travelers} 人 · ${isPerPerson ? '人均人民币口径' : '总花费人民币口径'}`, 48, 116);

            const estCnySum = items.reduce((s, x) => s + CurrencyRateService.toCny(Number(x.estCost) || 0, x.currency || planCurCode), 0);
            const actCnySum = items.reduce((s, x) => s + CurrencyRateService.toCny(Number(x.actCost) || 0, x.currency || planCurCode), 0);
            const budgetCny = CurrencyRateService.toCny(Number(plan.totalBudget) || 0, planCurCode);
            const kpis = [
                [isPerPerson ? `人均预算 (${travelers}人)` : '总预算上限 (CNY)', this.formatCnyValue(budgetCny / divisor), '#34d399'],
                [isPerPerson ? '人均预计花费' : '预计总花费 (CNY)', this.formatCnyValue(estCnySum / divisor), '#fbbf24'],
                [isPerPerson ? '人均实际支出' : '实际已花支出 (CNY)', this.formatCnyValue(actCnySum / divisor), '#38bdf8'],
                ['行程细项总数', `${items.length} 项安排`, '#c084fc']
            ];
            const kw = (W - 96 - 16 * 3) / 4;
            kpis.forEach(([k, v, col], idx) => {
                const x = 48 + idx * (kw + 16), y = 142;
                this._drawPosterRoundRect(ctx, x, y, kw, 76, 14);
                ctx.fillStyle = 'rgba(30, 41, 59, 0.75)'; ctx.fill();
                ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)'; ctx.stroke();
                ctx.fillStyle = '#94a3b8'; ctx.font = '12px "Noto Sans SC", sans-serif';
                ctx.fillText(k, x + 16, y + 28);
                ctx.fillStyle = col; ctx.font = 'bold 22px monospace';
                ctx.fillText(v, x + 16, y + 58);
            });

            if (!items.length) {
                ctx.fillStyle = '#94a3b8';
                ctx.font = '16px "Noto Sans SC", sans-serif';
                ctx.fillText('当前计划尚未添加分时行程明细', 48, 290);
            } else {
                items.forEach((it, idx) => {
                    const y = 244 + idx * (rowH + 10);
                    const cm = this.getPlannerCategoryMeta(it.cat);
                    const bm = this.getPlannerBookStatusMeta(it.bookStatus);
                    const timeRange = this.formatPlannerTimeRange(it);
                    const itCur = CurrencyRateService.normalizeCode(it.currency || planCurCode);
                    const itSym = CurrencyRateService.getSymbol(itCur);
                    const estRaw = Number(it.estCost) || 0;
                    const actRaw = Number(it.actCost) || 0;
                    const estCny = CurrencyRateService.toCny(estRaw, itCur);
                    const actCny = CurrencyRateService.toCny(actRaw, itCur);

                    this._drawPosterRoundRect(ctx, 48, y, W - 96, rowH, 14);
                    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)'; ctx.fill();
                    ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)'; ctx.stroke();

                    ctx.fillStyle = cm.color;
                    ctx.font = 'bold 13px monospace';
                    ctx.fillText(`${it.date || '--'}`, 66, y + 26);
                    ctx.fillStyle = '#fde68a';
                    ctx.fillText(this._fitCanvasText(ctx, timeRange, 175), 66, y + 48);
                    ctx.fillStyle = cm.color;
                    ctx.font = '11px "Noto Sans SC", sans-serif';
                    ctx.fillText(`${cm.emoji} ${cm.label}`, 66, y + 70);

                    const routePart = (it.cat === 'transport' && (it.fromPlace || it.toPlace))
                        ? `[${it.fromPlace || '待定'} → ${it.toPlace || '待定'}] `
                        : '';
                    ctx.fillStyle = '#f8fafc';
                    ctx.font = 'bold 16px "Noto Sans SC", sans-serif';
                    ctx.fillText(this._fitCanvasText(ctx, `${it.title}${it.city ? ' · ' + it.city : ''}`, 540), 260, y + 28);
                    ctx.fillStyle = routePart ? '#7dd3fc' : '#94a3b8';
                    ctx.font = '12px "Noto Sans SC", sans-serif';
                    ctx.fillText(this._fitCanvasText(ctx, `${routePart}${[it.detail, it.channel, it.note].filter(Boolean).join('  |  ') || '无附加地址/航班座位说明'}`, 560), 260, y + 58);

                    ctx.fillStyle = '#fde68a';
                    ctx.font = 'bold 12px "Noto Sans SC", sans-serif';
                    ctx.fillText(bm.label, 845, y + 32);

                    ctx.textAlign = 'right';
                    ctx.fillStyle = '#cbd5e1';
                    ctx.font = '12px monospace';
                    ctx.fillText(`预计 ${itSym}${estRaw.toLocaleString()}${itCur !== 'CNY' && estRaw > 0 ? ' (≈' + this.formatCnyValue(estCny / divisor) + ')' : ''}`, W - 66, y + 30);
                    ctx.fillStyle = '#34d399';
                    ctx.fillText(`实际 ${itSym}${actRaw.toLocaleString()}${itCur !== 'CNY' && actRaw > 0 ? ' (≈' + this.formatCnyValue(actCny / divisor) + ')' : ''}`, W - 66, y + 56);
                    ctx.textAlign = 'left';
                });
            }

            ctx.fillStyle = '#64748b';
            ctx.font = '12px "Noto Sans SC", sans-serif';
            ctx.fillText('星迹 · 环球旅行足迹图鉴  |  STARPATH TRAVEL PLANNER', 48, H - 24);
            this._downloadCanvasPng(canvas, `星迹旅行计划长图_${plan.title}_${GeoUtils.getLocalDateStr()}.png`, `旅行计划表「${plan.title}」超清长图`);
        },
});
