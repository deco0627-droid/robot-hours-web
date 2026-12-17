(function () {
  const source = window.ROBOT_HOURS_DATA;
  let activeYear = '2027';
  let activeSemester = '1';
  let data = getActiveData();
  let deleteMode = false;
  const yearCatalogKey = 'robot-hours-year-catalog-v1';
  const storageKey = () => activeYear === '2027'
    ? `robot-hours-2027-${activeSemester === '1' ? '1st' : '2nd'}-v2`
    : `robot-hours-year-${activeYear}-${activeSemester === '1' ? '1st' : '2nd'}-v1`;
  let edited = loadEdited();
  const grades = ['1학년', '2학년', '3학년'];

  const searchInput = document.querySelector('#searchInput');
  const teacherSearch = document.querySelector('#teacherSearch');
  const gradesGrid = document.querySelector('#gradesGrid');
  const summaryGrid = document.querySelector('#summaryGrid');
  const dialog = document.querySelector('#editDialog');
  const editForm = document.querySelector('#editForm');

  document.querySelector('#addYearBtn').addEventListener('click', openYearDialog);
  document.querySelector('#yearDialogClose').addEventListener('click', closeYearDialog);
  document.querySelector('#yearDialogCancel').addEventListener('click', closeYearDialog);
  document.querySelector('#yearForm').addEventListener('submit', addYear);

  document.querySelectorAll('.semester-tab').forEach(button => {
    button.addEventListener('click', () => {
      document.querySelectorAll('.semester-tab').forEach(tab => tab.classList.remove('active'));
      button.classList.add('active');
      activeSemester = button.dataset.semester;
      data = getActiveData();
      edited = loadEdited();
      refreshTeacherOptions();
      document.querySelector('.eyebrow').textContent =
        `${activeYear}학년도 · ${activeSemester}학기 · 로봇전기과`;
      closeSemesterMenu();
      renderYearTabs();
      renderGrades();
      renderSummary();
    });
  });

  // 학기 메뉴: 선택된 학년도 버튼 바로 아래에 띄움
  const semesterMenu = document.querySelector('.semester-tabs');
  function toggleSemesterMenu(button) {
    if (semesterMenu.classList.contains('open')) { closeSemesterMenu(); return; }
    const host = semesterMenu.offsetParent || document.body;
    const b = button.getBoundingClientRect(), h = host.getBoundingClientRect();
    semesterMenu.style.left = (b.left - h.left) + 'px';
    semesterMenu.style.top = (b.bottom - h.top + 4) + 'px';
    semesterMenu.classList.add('open');
  }
  function closeSemesterMenu() { semesterMenu.classList.remove('open'); }
  document.addEventListener('click', e => {
    if (!e.target.closest('.semester-tabs') && !e.target.closest('.year-flip')) closeSemesterMenu();
  });

  searchInput.addEventListener('input', renderGrades);
  teacherSearch.addEventListener('input', () => {
    renderGrades();
    renderSummary();
  });
  document.querySelector('#resetBtn').addEventListener('click', resetData);
  document.querySelector('#printBtn').addEventListener('click', () => window.print());
  document.querySelector('#csvBtn').addEventListener('click', downloadCsv);
  document.querySelector('#dialogClose').addEventListener('click', closeDialog);
  document.querySelector('#dialogCancel').addEventListener('click', closeDialog);
  editForm.addEventListener('submit', saveEdit);
  document.querySelector('#addSubjectBtn').addEventListener('click', openNewSubject);
  document.querySelector('#deleteSubjectBtn').addEventListener('click', deleteSubject);
  document.querySelector('#addTeacherBtn').addEventListener('click', openTeacherDialog);
  document.querySelector('#deleteModeBtn').addEventListener('click', toggleDeleteMode);
  document.querySelector('#teacherDialogClose').addEventListener('click', closeTeacherDialog);
  document.querySelector('#teacherDialogCancel').addEventListener('click', closeTeacherDialog);
  document.querySelector('#teacherForm').addEventListener('submit', addTeacher);

  document.querySelector('#editKind').addEventListener('change', updateTheoryOption);
  refreshTeacherOptions();

  renderYearTabs();
  renderGrades();
  renderSummary();

  function getYearCatalog() {
    try {
      const saved = JSON.parse(localStorage.getItem(yearCatalogKey));
      if (Array.isArray(saved) && saved.includes('2027')) return saved;
    } catch (_) {}
    return ['2027'];
  }

  function saveYearCatalog(years) {
    localStorage.setItem(yearCatalogKey, JSON.stringify(years));
  }

  function getCustomYearData(year) {
    try {
      return JSON.parse(localStorage.getItem(`robot-hours-year-${year}-data-v1`));
    } catch (_) {
      return null;
    }
  }

  function getActiveData() {
    if (activeYear === '2027') {
      return activeSemester === '1' ? source : source.secondSemester;
    }
    const yearData = getCustomYearData(activeYear);
    if (!yearData) return activeSemester === '1'
      ? { title: `${activeYear}학년도 1학기`, teachers: [...source.teachers], theory: [], practice: [] }
      : { title: `${activeYear}학년도 2학기`, teachers: [...source.teachers], theory: [], practice: [] };
    return activeSemester === '1' ? yearData.one : yearData.two;
  }

  function renderYearTabs() {
    const tabs = document.querySelector('#yearTabs');
    // 선택된 학년도 버튼은 '2027년'과 'N학기'가 번갈아 보이고, 누르면 1학기·2학기 메뉴가 열림 (학기 줄을 따로 두지 않음)
    tabs.innerHTML = getYearCatalog().map(year => year === activeYear
      ? `<button type="button" class="year-tab active year-flip" data-year="${year}" aria-haspopup="true" title="눌러서 학기 바꾸기">
          <span class="yf-a">${year}년</span><span class="yf-b">${activeSemester}학기</span><span class="yf-caret">▾</span></button>`
      : `<button type="button" class="year-tab" data-year="${year}">${year}</button>`
    ).join('');
    tabs.querySelectorAll('.year-tab').forEach(button => {
      button.addEventListener('click', () => {
        if (button.dataset.year === activeYear) { toggleSemesterMenu(button); return; }
        closeSemesterMenu();
        activeYear = button.dataset.year;
        data = getActiveData();
        edited = loadEdited();
        document.querySelector('.eyebrow').textContent =
          `${activeYear}학년도 · ${activeSemester}학기 · 로봇전기과`;
        refreshTeacherOptions();
        renderYearTabs();
        renderGrades();
        renderSummary();
      });
    });
  }

  function loadEdited() {
    try {
      const value = JSON.parse(localStorage.getItem(storageKey()));
      return value && typeof value === 'object' ? value : {};
    } catch (_) {
      return {};
    }
  }

  function allItems() {
    const deletedIds = edited.deletedIds || [];
    const items = [
      ...data.theory.map((item, index) => makeItem(item, 'theory', index)),
      ...data.practice.map((item, index) => makeItem(item, 'practice', index))
    ].filter(item => !deletedIds.includes(item.id));
    const custom = (edited.addedItems || []).map(item => ({
      ...item,
      id: item.id,
      hours: Number(item.hours) || 0
    }));
    return [...items, ...custom].filter(item => {
      return !deletedIds.includes(item.id);
    });
  }

  function getTeachers() {
    return [
      ...data.teachers,
      ...(edited.addedTeachers || [])
    ].filter((name, index, list) =>
      name && !(edited.deletedTeachers || []).includes(name) && list.indexOf(name) === index
    );
  }

  function refreshTeacherOptions() {
    const options = ['<option value="">미배정</option>', ...getTeachers().map(name =>
      `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`
    )].join('');
    document.querySelector('#editTeacher').innerHTML = options;
  }

  function makeItem(item, kind, index) {
    const id = `${kind}-${index}-${item.grade}`;
    return {
      id,
      grade: edited[id]?.grade ?? item.grade,
      subject: edited[id]?.subject ?? item.subject,
      teacher: edited[id]?.teacher ?? item.teacher,
      hours: edited[id]?.hours ?? item.hours,
      kind: edited[id]?.kind ?? kind,
      theoryDouble: edited[id]?.theoryDouble ?? item.theoryDouble ?? false,
      location: edited[id]?.location ?? item.location ?? '',
      subjectNote: edited[id]?.subjectNote ?? item.subjectNote ?? ''
    };
  }

  function renderGrades() {
    const query = searchInput.value.trim().toLowerCase();
    const teacherQuery = teacherSearch.value.trim().toLowerCase();
    const items = allItems();
    gradesGrid.innerHTML = grades.map(grade => {
      const gradeItems = items.filter(item =>
        item.grade === grade &&
        matches(item, query) &&
        (!teacherQuery || (item.teacher || '').toLowerCase().includes(teacherQuery))
      );
      const theory = gradeItems.filter(item => item.kind === 'theory');
      const practice = gradeItems.filter(item => item.kind === 'practice');

      return `
        <section class="grade-column">
          <h2 class="grade-title">${grade}</h2>
          ${renderKindSection('이론 교과', theory)}
          ${renderKindSection('실습 교과', practice)}
        </section>
      `;
    }).join('');

    gradesGrid.querySelectorAll('.edit-button').forEach(button => {
      button.addEventListener('click', () => openDialog(button.dataset.id));
    });
    gradesGrid.querySelectorAll('.assignment-delete').forEach(button => {
      button.addEventListener('click', () => deleteAssignmentFromCard(button.dataset.id, button.dataset.subject));
    });
    gradesGrid.querySelectorAll('.subject-location, .subject-note').forEach(input => {
      input.addEventListener('change', () => saveSubjectDetail(input));
    });
    gradesGrid.querySelectorAll('.teacher-select').forEach(select => {
      select.addEventListener('change', () => {
        const item = allItems().find(entry => entry.id === select.dataset.id);
        if (!item) return;
        const changed = {
          id: item.id,
          subject: item.subject,
          kind: item.kind,
          hours: item.hours,
          teacher: select.value,
          grade: item.grade,
          theoryDouble: item.theoryDouble,
          location: item.location,
          subjectNote: item.subjectNote
        };
        if (item.id.startsWith('custom-')) {
          edited.addedItems = (edited.addedItems || []).map(entry => entry.id === item.id ? changed : entry);
        } else {
          edited[item.id] = changed;
        }
        localStorage.setItem(storageKey(), JSON.stringify(edited));
        renderSummary();
      });
    });
  }

  function renderKindSection(title, items) {
    const colorClass = title.startsWith('이론') ? 'theory' : 'practice';
    const rows = items.length ? items.map(renderAssignmentRow).join('') :
      '<div class="empty-row">배정 항목이 없습니다.</div>';
    return `
      <section class="kind-section">
        <h3 class="kind-heading">
          <strong>${title}</strong>
          <span class="badge ${colorClass}">${items.length}건</span>
        </h3>
        ${rows}
      </section>
    `;
  }

  function renderAssignmentRow(item) {
    const teacherOptions = ['<option value="">미배정</option>', ...getTeachers().map(name =>
      `<option value="${escapeHtml(name)}"${name === item.teacher ? ' selected' : ''}>${escapeHtml(name)}</option>`
    )].join('');
    return `
      <article class="assignment-row">
        <div class="assignment-info">
          <h3>${escapeHtml(item.subject)}</h3>
          <div class="subject-meta-inputs">
            ${item.kind === 'practice' ? `
              <input class="subject-location" list="practiceRoomOptions" data-id="${escapeHtml(item.id)}" value="${escapeHtml(item.location || '')}" placeholder="실습실">
            ` : ''}
            <input class="subject-note" data-id="${escapeHtml(item.id)}" value="${escapeHtml(item.subjectNote || '')}" placeholder="과목 비고">
          </div>
          <select class="teacher-select" data-id="${escapeHtml(item.id)}" aria-label="${escapeHtml(item.subject)} 담당 교사">${teacherOptions}</select>
        </div>
        <div class="edit-row">
          <div class="hours"><span>시수</span><strong>${Number(item.hours) || 0}H</strong></div>
          <button class="edit-button" type="button" data-id="${escapeHtml(item.id)}" aria-label="${escapeHtml(item.subject)} 수정" title="과목 수정">✎</button>
          <button class="assignment-delete${deleteMode ? ' visible' : ''}" type="button" data-id="${escapeHtml(item.id)}" data-subject="${escapeHtml(item.subject)}" aria-label="${escapeHtml(item.subject)} 삭제" title="과목 삭제">×</button>
        </div>
      </article>
    `;
  }

  function saveSubjectDetail(input) {
    const id = input.dataset.id;
    const item = allItems().find(entry => entry.id === id);
    if (!item) return;
    const card = input.closest('.assignment-row');
    const locationInput = card?.querySelector('.subject-location');
    const noteInput = card?.querySelector('.subject-note');
    const changed = {
      id: item.id,
      subject: item.subject,
      kind: item.kind,
      hours: item.hours,
      teacher: item.teacher,
      grade: item.grade,
      theoryDouble: item.theoryDouble,
      location: locationInput?.value.trim() || item.location || '',
      subjectNote: noteInput?.value.trim() || item.subjectNote || ''
    };
    if (item.id.startsWith('custom-')) {
      edited.addedItems = (edited.addedItems || []).map(entry =>
        entry.id === item.id ? changed : entry
      );
    } else {
      edited[item.id] = changed;
    }
    localStorage.setItem(storageKey(), JSON.stringify(edited));
  }

  function matches(item, query) {
    return !query || `${item.subject} ${item.teacher} ${item.grade}`.toLowerCase().includes(query);
  }

  function openDialog(id) {
    const item = allItems().find(entry => entry.id === id);
    if (!item) return;
    refreshTeacherOptions();
    document.querySelector('#editId').value = item.id;
    document.querySelector('#dialogGrade').textContent = `${item.grade} · ${item.kind === 'theory' ? '이론 교과' : '실습 교과'}`;
    document.querySelector('#editSubject').value = item.subject;
    document.querySelector('#editKind').value = item.kind;
    document.querySelector('#editHours').value =
      item.theoryDouble ? Math.max(0, Number(item.hours) / 2) : item.hours;
    document.querySelector('#editTeacher').value = item.teacher || '';
    document.querySelector('#editGrade').value = item.grade;
    document.querySelector('#editLocation').value = item.location || '';
    document.querySelector('#editSubjectNote').value = item.subjectNote || '';
    document.querySelector('#editTheoryDouble').checked =
      item.kind === 'theory' && item.theoryDouble === true;
    document.querySelector('#deleteSubjectBtn').style.display = '';
    updateTheoryOption();
    dialog.showModal();
  }

  function closeDialog() {
    dialog.close();
  }

  function toggleDeleteMode() {
    deleteMode = !deleteMode;
    const button = document.querySelector('#deleteModeBtn');
    button.textContent = deleteMode ? '✓ 삭제 모드 종료' : '− 삭제 모드';
    button.setAttribute('aria-pressed', deleteMode ? 'true' : 'false');
    button.classList.toggle('active', deleteMode);
    renderGrades();
    renderSummary();
  }

  function updateTheoryOption() {
    const visible = document.querySelector('#editKind').value === 'theory';
    document.querySelector('#theoryOption').style.display = visible ? 'block' : 'none';
  }

  function openNewSubject() {
    refreshTeacherOptions();
    document.querySelector('#editId').value = `custom-${Date.now()}`;
    document.querySelector('#dialogGrade').textContent = '새 과목';
    document.querySelector('#editSubject').value = '';
    document.querySelector('#editKind').value = 'practice';
    document.querySelector('#editHours').value = 2;
    document.querySelector('#editGrade').value = '1학년';
    document.querySelector('#editTeacher').value = '';
    document.querySelector('#editLocation').value = '';
    document.querySelector('#editSubjectNote').value = '';
    document.querySelector('#editTheoryDouble').checked = false;
    document.querySelector('#deleteSubjectBtn').style.display = 'none';
    updateTheoryOption();
    dialog.showModal();
  }

  function deleteSubject() {
    const id = document.querySelector('#editId').value;
    if (!id || !confirm('이 과목을 삭제할까요?')) return;
    if (id.startsWith('custom-')) {
      edited.addedItems = (edited.addedItems || []).filter(item => item.id !== id);
    } else {
      edited.deletedIds = [...new Set([...(edited.deletedIds || []), id])];
    }
    localStorage.setItem(storageKey(), JSON.stringify(edited));
    dialog.close();
    renderGrades();
    renderSummary();
  }

  function deleteAssignmentFromCard(id, subject) {
    if (!confirm(`"${subject}" 과목을 삭제할까요?`)) return;
    if (id.startsWith('custom-')) {
      edited.addedItems = (edited.addedItems || []).filter(item => item.id !== id);
    } else {
      edited.deletedIds = [...new Set([...(edited.deletedIds || []), id])];
    }
    localStorage.setItem(storageKey(), JSON.stringify(edited));
    renderGrades();
    renderSummary();
  }

  function saveEdit(event) {
    event.preventDefault();
    const id = document.querySelector('#editId').value;
    const kind = document.querySelector('#editKind').value;
    const enteredHours = Math.max(0, Number(document.querySelector('#editHours').value) || 0);
    const theoryDouble = kind === 'theory' && document.querySelector('#editTheoryDouble').checked;
    const hours = theoryDouble ? enteredHours * 2 : enteredHours;
    const changed = {
      id,
      subject: document.querySelector('#editSubject').value.trim(),
      kind,
      hours,
      teacher: document.querySelector('#editTeacher').value,
      grade: document.querySelector('#editGrade').value,
      theoryDouble,
      location: document.querySelector('#editLocation').value.trim(),
      subjectNote: document.querySelector('#editSubjectNote').value.trim()
    };
    if (id.startsWith('custom-')) {
      const exists = (edited.addedItems || []).some(item => item.id === id);
      edited.addedItems = exists
        ? (edited.addedItems || []).map(item => item.id === id ? changed : item)
        : [...(edited.addedItems || []), changed];
    } else {
      edited[id] = changed;
    }
    localStorage.setItem(storageKey(), JSON.stringify(edited));
    dialog.close();
    renderGrades();
    renderSummary();
  }

  function renderSummary() {
    const query = teacherSearch.value.trim().toLowerCase();
    const teachers = getTeachers();
    const summary = Object.fromEntries(teachers.map(name => [name, { theory: 0, practice: 0 }]));
    allItems().forEach(item => {
      if (!item.teacher || !summary[item.teacher]) return;
      const kind = item.kind === 'practice' ? 'practice' : 'theory';
      summary[item.teacher][kind] += Number(item.hours) || 0;
    });

    const shownTeachers = teachers.filter(name => !query || name.toLowerCase().includes(query));
    summaryGrid.innerHTML = shownTeachers.length ? shownTeachers.map(name => {
      const value = summary[name];
      const total = value.theory + value.practice;
      return `
        <article class="summary-card">
          <div class="summary-card-head">
            <h2>${escapeHtml(name)}</h2>
            <div class="summary-card-actions">
              <button type="button" class="summary-edit" data-teacher="${escapeHtml(name)}" title="교사명 수정" aria-label="${escapeHtml(name)} 수정">✎</button>
              <button type="button" class="summary-delete${deleteMode ? ' visible' : ''}" data-teacher="${escapeHtml(name)}" title="교사 삭제" aria-label="${escapeHtml(name)} 삭제">×</button>
            </div>
          </div>
          <div class="summary-line"><span>이론</span><strong>${value.theory}H</strong></div>
          <div class="summary-line"><span>실습</span><strong>${value.practice}H</strong></div>
          <div class="summary-total"><span>합계</span><strong>${total}H</strong></div>
          <label class="summary-note">
            <span>비고</span>
            <input type="text" list="teacherNoteOptions" value="${escapeHtml(getTeacherNote(name))}" data-note-teacher="${escapeHtml(name)}" placeholder="담임·부장·비고">
          </label>
        </article>
      `;
    }).join('') : '<div class="empty-row">검색 결과가 없습니다.</div>';
    summaryGrid.querySelectorAll('.summary-delete').forEach(button => {
      button.addEventListener('click', () => deleteTeacher(button.dataset.teacher));
    });
    summaryGrid.querySelectorAll('.summary-edit').forEach(button => {
      button.addEventListener('click', () => renameTeacher(button.dataset.teacher));
    });
    summaryGrid.querySelectorAll('[data-note-teacher]').forEach(input => {
      input.addEventListener('change', () => {
        setTeacherNote(input.dataset.noteTeacher, input.value.trim());
      });
    });
    window.dispatchEvent(new CustomEvent('robot-hours-change'));
  }

  function teacherNotesKey() {
    return `robot-hours-year-${activeYear}-teacher-notes-v1`;
  }

  function getTeacherNote(name) {
    try {
      const notes = JSON.parse(localStorage.getItem(teacherNotesKey())) || {};
      return notes[name] || '';
    } catch (_) {
      return '';
    }
  }

  function setTeacherNote(name, note) {
    let notes = {};
    try {
      notes = JSON.parse(localStorage.getItem(teacherNotesKey())) || {};
    } catch (_) {}
    if (note) notes[name] = note;
    else delete notes[name];
    localStorage.setItem(teacherNotesKey(), JSON.stringify(notes));
  }

  function openYearDialog() {
    const catalog = getYearCatalog();
    const next = String(Math.max(...catalog.map(Number)) + 1);
    document.querySelector('#yearName').value = next;
    document.querySelector('#yearCopySource').value = '2027';
    document.querySelector('#yearDialog').showModal();
  }

  function closeYearDialog() {
    document.querySelector('#yearDialog').close();
  }

  function materializeSemester(base, semester) {
    let editedState = {};
    try {
      editedState = JSON.parse(localStorage.getItem(
        `robot-hours-2027-${semester === '1' ? '1st' : '2nd'}-v2`
      )) || {};
    } catch (_) {}
    const deletedIds = editedState.deletedIds || [];
    const theory = base.theory.map((item, index) => {
      const id = `theory-${index}-${item.grade}`;
      if (deletedIds.includes(id)) return null;
      return {
        grade: editedState[id]?.grade ?? item.grade,
        subject: editedState[id]?.subject ?? item.subject,
        teacher: editedState[id]?.teacher ?? item.teacher,
        hours: editedState[id]?.hours ?? item.hours,
        kind: editedState[id]?.kind ?? 'theory',
        theoryDouble: editedState[id]?.theoryDouble ?? item.theoryDouble ?? false,
        location: editedState[id]?.location ?? item.location ?? '',
        subjectNote: editedState[id]?.subjectNote ?? item.subjectNote ?? ''
      };
    }).filter(Boolean);
    const practice = base.practice.map((item, index) => {
      const id = `practice-${index}-${item.grade}`;
      if (deletedIds.includes(id)) return null;
      return {
        grade: editedState[id]?.grade ?? item.grade,
        subject: editedState[id]?.subject ?? item.subject,
        teacher: editedState[id]?.teacher ?? item.teacher,
        hours: editedState[id]?.hours ?? item.hours,
        kind: editedState[id]?.kind ?? 'practice',
        theoryDouble: editedState[id]?.theoryDouble ?? item.theoryDouble ?? false,
        location: editedState[id]?.location ?? item.location ?? '',
        subjectNote: editedState[id]?.subjectNote ?? item.subjectNote ?? ''
      };
    }).filter(Boolean);
    (editedState.addedItems || []).forEach(item => {
      if (item.kind === 'practice') practice.push({ ...item });
      else theory.push({ ...item });
    });
    const teachers = [
      ...base.teachers,
      ...(editedState.addedTeachers || [])
    ].filter((name, index, list) =>
      name && !(editedState.deletedTeachers || []).includes(name) && list.indexOf(name) === index
    );
    return { title: base.title, teachers, theory, practice };
  }

  function addYear(event) {
    event.preventDefault();
    const year = document.querySelector('#yearName').value.trim();
    if (!/^\d{4}$/.test(year)) return;
    const catalog = getYearCatalog();
    if (catalog.includes(year)) {
      alert('이미 추가된 학년도입니다.');
      return;
    }
    let yearData;
    const copySource = document.querySelector('#yearCopySource').value;
    if (copySource === '2027') {
      yearData = {
        one: materializeSemester(source, '1'),
        two: materializeSemester(source.secondSemester, '2')
      };
      yearData.one.title = `${year}학년도 1학기 로봇전기과 교과배정표`;
      yearData.two.title = `${year}학년도 2학기 로봇전기과 교과배정표`;
    } else {
      yearData = {
        one: { title: `${year}학년도 1학기`, teachers: [...source.teachers], theory: [], practice: [] },
        two: { title: `${year}학년도 2학기`, teachers: [...source.teachers], theory: [], practice: [] }
      };
    }
    localStorage.setItem(`robot-hours-year-${year}-data-v1`, JSON.stringify(yearData));
    saveYearCatalog([...catalog, year]);
    activeYear = year;
    data = getActiveData();
    edited = loadEdited();
    document.querySelector('.eyebrow').textContent = `${year}학년도 · ${activeSemester}학기 · 로봇전기과`;
    closeYearDialog();
    refreshTeacherOptions();
    renderYearTabs();
    renderGrades();
    renderSummary();
  }

  function resetData() {
    if (!confirm('모든 과목 수정 내용을 초기화할까요?')) return;
    localStorage.removeItem(storageKey());
    location.reload();
  }

  function openTeacherDialog() {
    renderTeacherManageList();
    document.querySelector('#teacherName').value = '';
    document.querySelector('#teacherDialog').showModal();
  }

  function closeTeacherDialog() {
    document.querySelector('#teacherDialog').close();
  }

  function addTeacher(event) {
    event.preventDefault();
    const name = document.querySelector('#teacherName').value.trim();
    if (!name) return;
    if (getTeachers().includes(name)) {
      alert('이미 등록된 교사명입니다.');
      return;
    }
    edited.addedTeachers = [...(edited.addedTeachers || []), name];
    edited.deletedTeachers = (edited.deletedTeachers || []).filter(value => value !== name);
    localStorage.setItem(storageKey(), JSON.stringify(edited));
    document.querySelector('#teacherName').value = '';
    refreshTeacherOptions();
    renderTeacherManageList();
    renderGrades();
    renderSummary();
  }

  function renderTeacherManageList() {
    const list = document.querySelector('#teacherManageList');
    list.innerHTML = getTeachers().map(name => `
      <div class="teacher-manage-row">
        <span>${escapeHtml(name)}</span>
        <button type="button" data-teacher="${escapeHtml(name)}">삭제</button>
      </div>
    `).join('');
    list.querySelectorAll('button').forEach(button => {
      button.addEventListener('click', () => deleteTeacher(button.dataset.teacher));
    });
  }

  function renameTeacher(oldName) {
    const newName = prompt(`${oldName} 교사명을 변경할 새 이름을 입력하세요`, oldName);
    if (newName === null) return;
    const name = newName.trim();
    if (!name) return;
    if (name !== oldName && getTeachers().includes(name)) {
      alert('이미 등록된 교사명입니다.');
      return;
    }
    if (name === oldName) return;

    let notes = {};
    try { notes = JSON.parse(localStorage.getItem(teacherNotesKey())) || {}; } catch (_) {}
    if (notes[oldName]) {
      notes[name] = notes[oldName];
      delete notes[oldName];
      localStorage.setItem(teacherNotesKey(), JSON.stringify(notes));
    }

    if ((edited.addedTeachers || []).includes(oldName)) {
      edited.addedTeachers = (edited.addedTeachers || []).map(value =>
        value === oldName ? name : value
      );
    } else {
      edited.deletedTeachers = [...new Set([...(edited.deletedTeachers || []), oldName])];
      edited.addedTeachers = [...new Set([...(edited.addedTeachers || []), name])];
    }

    allItems().forEach(item => {
      if (item.teacher !== oldName) return;
      if (item.id.startsWith('custom-')) {
        edited.addedItems = (edited.addedItems || []).map(entry =>
          entry.id === item.id ? { ...entry, teacher: name } : entry
        );
      } else {
        edited[item.id] = { ...item, teacher: name };
      }
    });

    localStorage.setItem(storageKey(), JSON.stringify(edited));
    refreshTeacherOptions();
    renderTeacherManageList();
    renderGrades();
    renderSummary();
  }

  function deleteTeacher(name) {
    if (!confirm(`${name} 교사를 목록에서 삭제할까요? 배정된 과목은 미배정으로 변경됩니다.`)) return;
    let notes = {};
    try { notes = JSON.parse(localStorage.getItem(teacherNotesKey())) || {}; } catch (_) {}
    delete notes[name];
    localStorage.setItem(teacherNotesKey(), JSON.stringify(notes));
    edited.deletedTeachers = [...new Set([...(edited.deletedTeachers || []), name])];
    allItems().forEach(item => {
      if (item.teacher !== name) return;
      if (item.id.startsWith('custom-')) {
        edited.addedItems = (edited.addedItems || []).map(entry =>
          entry.id === item.id ? { ...entry, teacher: '' } : entry
        );
      } else {
        edited[item.id] = { ...item, teacher: '' };
      }
    });
    localStorage.setItem(storageKey(), JSON.stringify(edited));
    refreshTeacherOptions();
    renderTeacherManageList();
    renderGrades();
    renderSummary();
  }

  function downloadCsv() {
    const rows = [['학년', '구분', '과목명', '담당교사', '시수', '실습실', '과목 비고']];
    allItems().forEach(item => {
      rows.push([item.grade, item.kind === 'theory' ? '이론' : '실습', item.subject, item.teacher || '미배정', item.hours, item.location || '', item.subjectNote || '']);
    });
    rows.push([]);
    rows.push(['교사명', '이론 시수', '실습 시수', '합계', '비고']);
    const teachers = getTeachers();
    const summary = Object.fromEntries(teachers.map(name => [name, { theory: 0, practice: 0 }]));
    allItems().forEach(item => {
      if (!item.teacher || !summary[item.teacher]) return;
      summary[item.teacher][item.kind === 'practice' ? 'practice' : 'theory'] += Number(item.hours) || 0;
    });
    teachers.forEach(name => {
      const value = summary[name];
      rows.push([name, value.theory, value.practice, value.theory + value.practice, getTeacherNote(name)]);
    });
    const csv = '\ufeff' + rows.map(row => row.map(csvCell).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = '2027학년도_1학기_교과배정.csv';
    link.click();
    URL.revokeObjectURL(url);
  }

  function csvCell(value) {
    return `"${String(value ?? '').replace(/"/g, '""')}"`;
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, char => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[char]);
  }

  // 시간표(timetable.js)가 현재 학년도·학기의 교과배정을 읽어 가는 창구 (읽기 전용)
  window.RobotHours = {
    items: () => allItems(),
    teachers: () => getTeachers(),
    period: () => ({ year: activeYear, semester: activeSemester })
  };

  // 공유 저장소(sync.js)에서 다른 선생님이 고친 내용을 받아 오면 다시 그리기
  window.addEventListener('robot-remote-change', () => {
    if (!getYearCatalog().includes(activeYear)) activeYear = '2027';
    data = getActiveData();
    edited = loadEdited();
    document.querySelector('.eyebrow').textContent = `${activeYear}학년도 · ${activeSemester}학기 · 로봇전기과`;
    refreshTeacherOptions();
    renderYearTabs();
    renderGrades();
    renderSummary();
  });
})();
