import { useState, useRef, useEffect, type ChangeEvent } from 'react';
import { sanitizeRichHtml } from '@/utils/sanitizeRichHtml';
import {
  LuBold,
  LuItalic,
  LuUnderline,
  LuStrikethrough,
  LuList,
  LuListOrdered,
  LuAlignLeft,
  LuAlignCenter,
  LuAlignRight,
  LuAlignJustify,
  LuLink,
  LuUnlink,
  LuImage,
  LuUpload,
  LuTable,
  LuMinus,
  LuEye,
  LuRotateCcw,
  LuRotateCw,
  LuEraser,
  LuSparkles,
  LuX,
  LuCheck,
} from 'react-icons/lu';

export type RichHtmlEditorProps = {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  label?: string;
  helperText?: string;
  minHeight?: string;
  className?: string;
  templateType?: 'course' | 'syllabus' | 'materials' | 'email';
  showTemplateButton?: boolean;
  allowImages?: boolean;
  invalid?: boolean;
};

export const RichHtmlEditor = ({
  value,
  onChange,
  placeholder = 'Write comprehensive course description, objectives, and curriculum highlights...',
  label,
  helperText,
  minHeight = '280px',
  className = '',
  templateType = 'course',
  showTemplateButton = true,
  allowImages = true,
  invalid = false,
}: RichHtmlEditorProps) => {
  const editorRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Modes: 'visual' | 'code' | 'preview'
  const [mode, setMode] = useState<'visual' | 'code' | 'preview'>('visual');

  // Inline Toolbars (No popup modals)
  const [isLinkBarOpen, setIsLinkBarOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkText, setLinkText] = useState('');
  const [linkNewTab, setLinkNewTab] = useState(true);

  const [isImageBarOpen, setIsImageBarOpen] = useState(false);
  const [imageUrl, setImageUrl] = useState('');
  const [imageAlt, setImageAlt] = useState('');

  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');

  // Keep internal HTML synced without breaking cursor position
  useEffect(() => {
    if (editorRef.current && mode === 'visual') {
      const safeHtml = sanitizeRichHtml(value || '');
      if (editorRef.current.innerHTML !== safeHtml) {
        editorRef.current.innerHTML = safeHtml;
      }
    }
  }, [value, mode]);

  const handleEditorInput = () => {
    if (editorRef.current) {
      const html = editorRef.current.innerHTML;
      onChange(html === '<p><br></p>' || html === '<br>' ? '' : html);
    }
  };

  const executeCommand = (command: string, arg: string | undefined = undefined) => {
    if (mode !== 'visual') return;
    editorRef.current?.focus();
    document.execCommand(command, false, arg);
    handleEditorInput();
  };

  const handleFormatBlock = (tag: string) => {
    if (!tag) return;
    executeCommand('formatBlock', tag);
  };

  // Inline Link Tool
  const toggleLinkBar = () => {
    if (!isLinkBarOpen) {
      const selection = window.getSelection();
      setLinkText(selection ? selection.toString() : '');
      setLinkUrl('');
      setLinkNewTab(true);
      setIsImageBarOpen(false);
      setIsLinkBarOpen(true);
    } else {
      setIsLinkBarOpen(false);
    }
  };

  const submitLink = () => {
    if (!linkUrl.trim()) return;
    editorRef.current?.focus();
    const formattedUrl = linkUrl.startsWith('http://') || linkUrl.startsWith('https://') || linkUrl.startsWith('mailto:')
      ? linkUrl.trim()
      : `https://${linkUrl.trim()}`;

    const targetAttr = linkNewTab ? ' target="_blank" rel="noopener noreferrer"' : '';
    const textToInsert = linkText.trim() || formattedUrl;
    const linkHtml = `<a href="${formattedUrl}"${targetAttr} class="text-blue-600 underline hover:text-blue-800 font-medium">${textToInsert}</a>`;

    document.execCommand('insertHTML', false, linkHtml);
    handleEditorInput();
    setIsLinkBarOpen(false);
  };

  // Inline Image Tool
  const toggleImageBar = () => {
    if (!isImageBarOpen) {
      setImageUrl('');
      setImageAlt('');
      setIsLinkBarOpen(false);
      setIsImageBarOpen(true);
    } else {
      setIsImageBarOpen(false);
    }
  };

  const handleFileUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      alert('Please upload a valid image file (PNG, JPG, WEBP, etc.)');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const base64 = reader.result as string;
      editorRef.current?.focus();
      const imgHtml = `
        <figure class="my-4 text-center">
          <img src="${base64}" alt="${file.name}" class="inline-block max-w-full rounded-xl border border-default-200 shadow-sm transition hover:shadow-md" style="max-height: 400px; object-fit: contain;" />
          <figcaption class="mt-1 text-xs text-default-500 italic">${file.name}</figcaption>
        </figure>
        <p><br></p>
      `;
      document.execCommand('insertHTML', false, imgHtml);
      handleEditorInput();
      setIsImageBarOpen(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    };
    reader.readAsDataURL(file);
  };

  const submitImageUrl = () => {
    if (!imageUrl.trim()) return;
    editorRef.current?.focus();
    const imgHtml = `
      <figure class="my-4 text-center">
        <img src="${imageUrl.trim()}" alt="${imageAlt.trim() || 'Course Illustration'}" class="inline-block max-w-full rounded-xl border border-default-200 shadow-sm" style="max-height: 400px; object-fit: contain;" />
        ${imageAlt.trim() ? `<figcaption class="mt-1 text-xs text-default-500 italic">${imageAlt.trim()}</figcaption>` : ''}
      </figure>
      <p><br></p>
    `;
    document.execCommand('insertHTML', false, imgHtml);
    handleEditorInput();
    setIsImageBarOpen(false);
    setImageUrl('');
    setImageAlt('');
  };

  // Insert Responsive Table
  const insertTable = () => {
    editorRef.current?.focus();
    const tableHtml = `
      <div class="my-4 overflow-x-auto">
        <table class="w-full border-collapse border border-default-300 text-sm">
          <thead>
            <tr class="bg-default-100 text-default-800">
              <th class="border border-default-300 px-3 py-2 text-start font-semibold">Module / Phase</th>
              <th class="border border-default-300 px-3 py-2 text-start font-semibold">Key Topics & Learnings</th>
              <th class="border border-default-300 px-3 py-2 text-center font-semibold">Duration</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td class="border border-default-300 px-3 py-2 font-medium">Phase 1: Foundations</td>
              <td class="border border-default-300 px-3 py-2 text-default-600">Core concepts, fundamental theory, and principles</td>
              <td class="border border-default-300 px-3 py-2 text-center text-default-600">4 Weeks</td>
            </tr>
            <tr>
              <td class="border border-default-300 px-3 py-2 font-medium">Phase 2: Applied Skills</td>
              <td class="border border-default-300 px-3 py-2 text-default-600">Practical labs, real-world case studies, and tools</td>
              <td class="border border-default-300 px-3 py-2 text-center text-default-600">6 Weeks</td>
            </tr>
            <tr>
              <td class="border border-default-300 px-3 py-2 font-medium">Phase 3: Capstone</td>
              <td class="border border-default-300 px-3 py-2 text-default-600">Industry project portfolio & certification prep</td>
              <td class="border border-default-300 px-3 py-2 text-center text-default-600">2 Weeks</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p><br></p>
    `;
    document.execCommand('insertHTML', false, tableHtml);
    handleEditorInput();
  };

  // Insert Standard Professional Template based on templateType
  const insertCourseTemplate = () => {
    editorRef.current?.focus();
    let templateHtml = '';

    if (templateType === 'email') {
      templateHtml = `
        <p>Hello,</p>
        <p>Write your email message here.</p>
        <p>Regards,<br>Institution Team</p>
      `;
    } else if (templateType === 'syllabus') {
      templateHtml = `
        <h2 class="text-xl font-bold text-default-900 mb-2">Curriculum & Syllabus Breakdown</h2>
        <p class="text-default-700 leading-relaxed mb-4">
          Structured week-by-week curriculum combining theoretical principles with laboratory practice and capstone milestones.
        </p>

        <h3 class="text-base font-semibold text-blue-700 mt-4 mb-2">Unit 1: Foundations & Core Concepts (Weeks 1 - 4)</h3>
        <ul class="list-disc list-inside space-y-1 text-default-700 mb-3 ps-2">
          <li><strong>Week 1:</strong> Introduction to core principles and domain standards.</li>
          <li><strong>Week 2:</strong> Foundational theory, models, and terminology.</li>
          <li><strong>Week 3:</strong> Practical lab setup and baseline problem solving.</li>
          <li><strong>Week 4:</strong> Review, unit quiz, and concept milestone.</li>
        </ul>

        <h3 class="text-base font-semibold text-blue-700 mt-4 mb-2">Unit 2: Applied Techniques & Methodologies (Weeks 5 - 8)</h3>
        <ul class="list-disc list-inside space-y-1 text-default-700 mb-3 ps-2">
          <li><strong>Week 5:</strong> Advanced industry techniques and practical workflows.</li>
          <li><strong>Week 6:</strong> Collaborative laboratory exercise with case study.</li>
          <li><strong>Week 7:</strong> Real-world scenario problem formulation and solution.</li>
          <li><strong>Week 8:</strong> Mid-term comprehensive assessment & code/project review.</li>
        </ul>

        <h3 class="text-base font-semibold text-blue-700 mt-4 mb-2">Unit 3: Specialization & Capstone Project (Weeks 9 - 12)</h3>
        <ul class="list-disc list-inside space-y-1 text-default-700 mb-3 ps-2">
          <li><strong>Week 9:</strong> Project scoping, requirements analysis, and design.</li>
          <li><strong>Week 10:</strong> Guided lab implementation and peer mentoring.</li>
          <li><strong>Week 11:</strong> Verification, testing, and portfolio documentation.</li>
          <li><strong>Week 12:</strong> Final capstone presentation and certification evaluation.</li>
        </ul>
        <p><br></p>
      `;
    } else if (templateType === 'materials') {
      templateHtml = `
        <h2 class="text-xl font-bold text-default-900 mb-2">Course Materials & Learning Resources</h2>
        <p class="text-default-700 leading-relaxed mb-4">
          Prescribed textbooks, digital PDF repositories, software tools, and online lecture references for students.
        </p>

        <h3 class="text-base font-semibold text-emerald-700 mt-4 mb-2">Prescribed Textbooks & Reference Books</h3>
        <ul class="list-disc list-inside space-y-1 text-default-700 mb-3 ps-2">
          <li><strong>Primary Textbook:</strong> Fundamental Principles & Applications (3rd Edition) - <em>Author / Publisher</em></li>
          <li><strong>Reference Guide:</strong> Practical Student Companion & Problem Sets - <em>Author / Publisher</em></li>
        </ul>

        <h3 class="text-base font-semibold text-emerald-700 mt-4 mb-2">Digital Lecture Notes & Drive Repositories</h3>
        <ul class="list-disc list-inside space-y-1 text-default-700 mb-3 ps-2">
          <li><a href="https://drive.google.com" target="_blank" rel="noopener noreferrer" class="text-blue-600 underline font-medium">Download Module Lecture Slides & Handouts (PDF)</a></li>
          <li><a href="https://drive.google.com" target="_blank" rel="noopener noreferrer" class="text-blue-600 underline font-medium">Access Institutional Cloud Lab Repository & Datasets</a></li>
        </ul>

        <h3 class="text-base font-semibold text-emerald-700 mt-4 mb-2">Recommended Software & Tools</h3>
        <ul class="list-disc list-inside space-y-1 text-default-700 mb-3 ps-2">
          <li>Community or Institutional Software Suite (Version 2026+)</li>
          <li>Online Collaborative Development & Testing Platform</li>
        </ul>
        <p><br></p>
      `;
    } else {
      templateHtml = `
        <h2 class="text-xl font-bold text-default-900 mb-2">Program Overview</h2>
        <p class="text-default-700 leading-relaxed mb-4">
          This comprehensive course is designed to equip students with practical skills, rigorous academic foundations, and industry-aligned competencies needed to excel in modern workplaces.
        </p>

        <h3 class="text-lg font-semibold text-default-800 mt-4 mb-2">Key Course Highlights</h3>
        <ul class="list-disc list-inside space-y-1 text-default-700 mb-4 ps-2">
          <li><strong>Industry-Aligned Curriculum:</strong> Constantly updated with real-world case studies.</li>
          <li><strong>Hands-on Labs:</strong> 60% practical sessions with guided mentorship.</li>
          <li><strong>Recognized Credential:</strong> Institutional certificate awarded upon completion.</li>
          <li><strong>Career & Placement Assistance:</strong> Resume review, mock interviews, and recruiter connections.</li>
        </ul>

        <h3 class="text-lg font-semibold text-default-800 mt-4 mb-2">What You Will Learn</h3>
        <ul class="list-disc list-inside space-y-1 text-default-700 mb-4 ps-2">
          <li>Core theoretical frameworks and foundational principles.</li>
          <li>Analytical problem solving and best practices in the field.</li>
          <li>Modern software tools and technical methodologies.</li>
          <li>Collaborative project delivery and portfolio development.</li>
        </ul>

        <h3 class="text-lg font-semibold text-default-800 mt-4 mb-2">Career Opportunities & Scope</h3>
        <p class="text-default-700 mb-2">Graduates of this program are qualified for diverse roles including:</p>
        <ul class="list-disc list-inside space-y-1 text-default-700 mb-4 ps-2">
          <li>Specialist / Associate Practitioner</li>
          <li>Technical Lead / Consultant</li>
          <li>Operations & Strategy Coordinator</li>
        </ul>
        <p><br></p>
      `;
    }

    document.execCommand('insertHTML', false, templateHtml);
    handleEditorInput();
  };

  // Word and Char Count
  const textContent = (value || '').replace(/<[^>]+>/g, ' ').trim();
  const wordCount = textContent ? textContent.split(/\s+/).length : 0;
  const charCount = textContent ? textContent.length : 0;

  return (
    <div className={`flex flex-col rounded-xl border border-default-200 bg-white shadow-xs overflow-hidden ${className}`}>
      {/* Hidden File Input for Image Upload */}
      {allowImages && (
        <input
          type="file"
          ref={fileInputRef}
          onChange={handleFileUpload}
          accept="image/png, image/jpeg, image/jpg, image/webp, image/gif"
          className="hidden"
        />
      )}

      {/* Header with Title and Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between border-b border-default-200 bg-default-50/70 px-3.5 py-2 gap-2">
        <div className="flex items-center gap-2">
          {label && (
            <span className="text-xs font-semibold text-default-800 uppercase tracking-wider">
              {label}
            </span>
          )}
          <span className="inline-flex items-center rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700">
            HTML Rich Editor
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {/* Quick Template Insert */}
          {showTemplateButton && (
            <button
              type="button"
              onClick={insertCourseTemplate}
              title="Insert Pre-Structured Template"
              className="inline-flex items-center gap-1 rounded-md border border-default-200 bg-white px-2 py-1 text-xs font-medium text-default-700 hover:bg-default-100 transition shadow-2xs"
            >
              <LuSparkles className="size-3 text-amber-500" />
              Insert Template
            </button>
          )}

          {/* Mode Tabs: Visual, HTML Code, Portal Preview */}
          <div className="flex rounded-md border border-default-200 bg-default-100 p-0.5">
            <button
              type="button"
              onClick={() => setMode('visual')}
              className={`rounded px-2.5 py-1 text-xs font-medium transition ${
                mode === 'visual'
                  ? 'bg-white text-blue-700 shadow-2xs font-semibold'
                  : 'text-default-500 hover:text-default-800'
              }`}
            >
              Visual
            </button>
            <button
              type="button"
              onClick={() => setMode('code')}
              className={`rounded px-2.5 py-1 text-xs font-medium transition ${
                mode === 'code'
                  ? 'bg-white text-blue-700 shadow-2xs font-semibold'
                  : 'text-default-500 hover:text-default-800'
              }`}
            >
              HTML Code
            </button>
            <button
              type="button"
              onClick={() => setMode('preview')}
              className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium transition ${
                mode === 'preview'
                  ? 'bg-blue-600 text-white shadow-2xs font-semibold'
                  : 'text-default-600 hover:text-blue-700'
              }`}
            >
              <LuEye className="size-3.5" />
              Portal Preview
            </button>
          </div>
        </div>
      </div>

      {/* Toolbar (Available in Visual Mode) */}
      {mode === 'visual' && (
        <div className="flex flex-wrap items-center gap-1 border-b border-default-200 bg-white px-2.5 py-1.5 text-default-600">
          {/* Headings Dropdown */}
          <select
            onChange={e => {
              handleFormatBlock(e.target.value);
              e.target.value = '';
            }}
            defaultValue=""
            className="h-8 rounded border border-default-200 bg-white px-2 text-xs font-medium text-default-700 outline-none hover:border-default-300 focus:border-blue-500"
            title="Text Style & Headings"
          >
            <option value="" disabled>Format</option>
            <option value="p">Paragraph</option>
            <option value="h1">Heading 1</option>
            <option value="h2">Heading 2</option>
            <option value="h3">Heading 3</option>
            <option value="blockquote">Quote Block</option>
          </select>

          <div className="h-5 w-px bg-default-200 mx-1" />

          {/* Text Styling */}
          <button
            type="button"
            onClick={() => executeCommand('bold')}
            className="rounded p-1.5 hover:bg-default-100 hover:text-default-900 transition"
            title="Bold (Ctrl+B)"
          >
            <LuBold className="size-4" />
          </button>
          <button
            type="button"
            onClick={() => executeCommand('italic')}
            className="rounded p-1.5 hover:bg-default-100 hover:text-default-900 transition"
            title="Italic (Ctrl+I)"
          >
            <LuItalic className="size-4" />
          </button>
          <button
            type="button"
            onClick={() => executeCommand('underline')}
            className="rounded p-1.5 hover:bg-default-100 hover:text-default-900 transition"
            title="Underline (Ctrl+U)"
          >
            <LuUnderline className="size-4" />
          </button>
          <button
            type="button"
            onClick={() => executeCommand('strikeThrough')}
            className="rounded p-1.5 hover:bg-default-100 hover:text-default-900 transition"
            title="Strikethrough"
          >
            <LuStrikethrough className="size-4" />
          </button>

          <div className="h-5 w-px bg-default-200 mx-1" />

          {/* Lists */}
          <button
            type="button"
            onClick={() => executeCommand('insertUnorderedList')}
            className="rounded p-1.5 hover:bg-default-100 hover:text-default-900 transition"
            title="Bullet List"
          >
            <LuList className="size-4" />
          </button>
          <button
            type="button"
            onClick={() => executeCommand('insertOrderedList')}
            className="rounded p-1.5 hover:bg-default-100 hover:text-default-900 transition"
            title="Numbered List"
          >
            <LuListOrdered className="size-4" />
          </button>

          <div className="h-5 w-px bg-default-200 mx-1" />

          {/* Alignment */}
          <button
            type="button"
            onClick={() => executeCommand('justifyLeft')}
            className="rounded p-1.5 hover:bg-default-100 hover:text-default-900 transition"
            title="Align Left"
          >
            <LuAlignLeft className="size-4" />
          </button>
          <button
            type="button"
            onClick={() => executeCommand('justifyCenter')}
            className="rounded p-1.5 hover:bg-default-100 hover:text-default-900 transition"
            title="Align Center"
          >
            <LuAlignCenter className="size-4" />
          </button>
          <button
            type="button"
            onClick={() => executeCommand('justifyRight')}
            className="rounded p-1.5 hover:bg-default-100 hover:text-default-900 transition"
            title="Align Right"
          >
            <LuAlignRight className="size-4" />
          </button>
          <button
            type="button"
            onClick={() => executeCommand('justifyFull')}
            className="rounded p-1.5 hover:bg-default-100 hover:text-default-900 transition"
            title="Justify"
          >
            <LuAlignJustify className="size-4" />
          </button>

          <div className="h-5 w-px bg-default-200 mx-1" />

          {/* Hyperlink */}
          <button
            type="button"
            onClick={toggleLinkBar}
            className={`rounded p-1.5 transition ${isLinkBarOpen ? 'bg-blue-100 text-blue-700' : 'hover:bg-default-100 hover:text-default-900'}`}
            title="Insert Hyperlink"
          >
            <LuLink className="size-4" />
          </button>
          <button
            type="button"
            onClick={() => executeCommand('unlink')}
            className="rounded p-1.5 hover:bg-default-100 hover:text-default-900 transition"
            title="Remove Hyperlink"
          >
            <LuUnlink className="size-4" />
          </button>

          {/* Image & Table */}
          {allowImages && (
            <>
              <button
                type="button"
                onClick={toggleImageBar}
                className={`rounded p-1.5 transition ${isImageBarOpen ? 'bg-blue-100 text-blue-700' : 'hover:bg-default-100 hover:text-default-900'}`}
                title="Insert Image (URL or Upload)"
              >
                <LuImage className="size-4" />
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="rounded p-1.5 hover:bg-default-100 hover:text-default-900 transition"
                title="Upload Local Image directly"
              >
                <LuUpload className="size-4 text-emerald-600" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={insertTable}
            className="rounded p-1.5 hover:bg-default-100 hover:text-default-900 transition"
            title="Insert Syllabus / Curriculum Table"
          >
            <LuTable className="size-4 text-indigo-600" />
          </button>
          <button
            type="button"
            onClick={() => executeCommand('insertHorizontalRule')}
            className="rounded p-1.5 hover:bg-default-100 hover:text-default-900 transition"
            title="Horizontal Divider"
          >
            <LuMinus className="size-4" />
          </button>

          <div className="h-5 w-px bg-default-200 mx-1" />

          {/* Clear Formatting & History */}
          <button
            type="button"
            onClick={() => executeCommand('removeFormat')}
            className="rounded p-1.5 hover:bg-default-100 hover:text-rose-600 transition"
            title="Clear Formatting"
          >
            <LuEraser className="size-4" />
          </button>
          <button
            type="button"
            onClick={() => executeCommand('undo')}
            className="rounded p-1.5 hover:bg-default-100 hover:text-default-900 transition"
            title="Undo (Ctrl+Z)"
          >
            <LuRotateCcw className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={() => executeCommand('redo')}
            className="rounded p-1.5 hover:bg-default-100 hover:text-default-900 transition"
            title="Redo (Ctrl+Y)"
          >
            <LuRotateCw className="size-3.5" />
          </button>
        </div>
      )}

      {/* INLINE EXPANDABLE LINK TOOLBAR (NO POPUP MODAL) */}
      {isLinkBarOpen && (
        <div className="flex flex-wrap items-center gap-2 border-b border-blue-200 bg-blue-50/70 px-3 py-2 text-xs">
          <span className="font-semibold text-blue-900 flex items-center gap-1">
            <LuLink className="size-3.5" /> Link:
          </span>
          <input
            type="url"
            placeholder="URL (e.g. https://example.com/syllabus.pdf)"
            value={linkUrl}
            onChange={e => setLinkUrl(e.target.value)}
            className="rounded border border-blue-300 bg-white px-2 py-1 text-xs outline-none focus:border-blue-500 w-56"
          />
          <input
            type="text"
            placeholder="Link text (optional)"
            value={linkText}
            onChange={e => setLinkText(e.target.value)}
            className="rounded border border-blue-300 bg-white px-2 py-1 text-xs outline-none focus:border-blue-500 w-44"
          />
          <label className="flex items-center gap-1 text-blue-900 cursor-pointer">
            <input
              type="checkbox"
              checked={linkNewTab}
              onChange={e => setLinkNewTab(e.target.checked)}
              className="rounded text-blue-600"
            />
            <span>New tab</span>
          </label>
          <button
            type="button"
            onClick={submitLink}
            className="inline-flex items-center gap-1 rounded bg-blue-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <LuCheck className="size-3" /> Apply Link
          </button>
          <button
            type="button"
            onClick={() => setIsLinkBarOpen(false)}
            className="rounded p-1 text-default-400 hover:text-default-700"
          >
            <LuX className="size-3.5" />
          </button>
        </div>
      )}

      {/* INLINE EXPANDABLE IMAGE TOOLBAR (NO POPUP MODAL) */}
      {allowImages && isImageBarOpen && (
        <div className="flex flex-wrap items-center gap-2 border-b border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs">
          <span className="font-semibold text-emerald-900 flex items-center gap-1">
            <LuImage className="size-3.5" /> Image:
          </span>
          <input
            type="url"
            placeholder="Image URL (e.g. https://...)"
            value={imageUrl}
            onChange={e => setImageUrl(e.target.value)}
            className="rounded border border-emerald-300 bg-white px-2 py-1 text-xs outline-none focus:border-emerald-500 w-64"
          />
          <input
            type="text"
            placeholder="Caption / Alt text"
            value={imageAlt}
            onChange={e => setImageAlt(e.target.value)}
            className="rounded border border-emerald-300 bg-white px-2 py-1 text-xs outline-none focus:border-emerald-500 w-44"
          />
          <button
            type="button"
            onClick={submitImageUrl}
            className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            <LuCheck className="size-3" /> Insert URL
          </button>
          <span className="text-emerald-700 font-semibold">or</span>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1 rounded border border-emerald-400 bg-white px-2.5 py-1 text-xs font-medium text-emerald-800 hover:bg-emerald-100"
          >
            <LuUpload className="size-3" /> Browse File
          </button>
          <button
            type="button"
            onClick={() => setIsImageBarOpen(false)}
            className="rounded p-1 text-default-400 hover:text-default-700"
          >
            <LuX className="size-3.5" />
          </button>
        </div>
      )}

      {/* BODY AREA (Visual, Code, or Inline Portal Preview) */}
      <div className="relative">
        {/* 1. Visual Mode */}
        {mode === 'visual' && (
          <div
            ref={editorRef}
            contentEditable
            onInput={handleEditorInput}
            onBlur={handleEditorInput}
            style={{ minHeight }}
            data-placeholder={placeholder}
            aria-invalid={invalid}
            aria-required="true"
            className={`prose max-w-none p-4 text-sm text-default-800 outline-none overflow-y-auto before:text-default-400 empty:before:content-[attr(data-placeholder)] cursor-text selection:bg-blue-100 ${invalid ? 'ring-1 ring-inset ring-red-500' : ''}`}
          />
        )}

        {/* 2. HTML Code Mode */}
        {mode === 'code' && (
          <textarea
            value={value || ''}
            onChange={e => onChange(e.target.value)}
            placeholder="Write raw HTML (e.g. <h2>Overview</h2><p>...</p>)..."
            style={{ minHeight }}
            aria-invalid={invalid}
            aria-required="true"
            className={`w-full p-4 font-mono text-xs text-default-800 bg-default-50/50 outline-none resize-y border-none ${invalid ? 'ring-1 ring-inset ring-red-500' : ''}`}
          />
        )}

        {/* 3. INLINE PORTAL PREVIEW MODE (NO POPUP MODAL) */}
        {mode === 'preview' && (
          <div className="bg-default-100/60 p-4 border-b border-default-200">
            {/* Device Switcher Header */}
            <div className="flex items-center justify-between mb-3 bg-white p-2.5 rounded-lg border border-default-200 shadow-2xs">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-semibold text-blue-800">
                  <LuEye className="size-3.5" /> {templateType === 'email' ? 'Email Preview' : 'Live Portal Simulation'}
                </span>
                <span className="hidden sm:inline text-xs text-default-500">
                  {templateType === 'email'
                    ? 'Preview the formatted email message'
                    : 'Matches public Online Admission & Enquiry frontend display'}
                </span>
              </div>

              <div className="flex rounded-md border border-default-200 bg-default-50 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setPreviewDevice('desktop')}
                  className={`px-2.5 py-0.5 rounded font-medium transition ${
                    previewDevice === 'desktop' ? 'bg-white text-blue-700 shadow-2xs font-semibold' : 'text-default-600'
                  }`}
                >
                  Desktop
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewDevice('tablet')}
                  className={`px-2.5 py-0.5 rounded font-medium transition ${
                    previewDevice === 'tablet' ? 'bg-white text-blue-700 shadow-2xs font-semibold' : 'text-default-600'
                  }`}
                >
                  Tablet
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewDevice('mobile')}
                  className={`px-2.5 py-0.5 rounded font-medium transition ${
                    previewDevice === 'mobile' ? 'bg-white text-blue-700 shadow-2xs font-semibold' : 'text-default-600'
                  }`}
                >
                  Mobile
                </button>
              </div>
            </div>

            {/* Simulated Portal Content */}
            <div className="flex justify-center">
              <div
                className={`bg-white rounded-xl border border-default-200 shadow-sm p-6 transition-all duration-200 ${
                  previewDevice === 'mobile'
                    ? 'w-[420px]'
                    : previewDevice === 'tablet'
                    ? 'w-[768px]'
                    : 'w-full'
                }`}
                style={{ minHeight }}
              >
                {value ? (
                  <div
                    className="prose max-w-none text-default-800 leading-relaxed font-normal"
                    dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(value) }}
                  />
                ) : (
                  <div className="py-12 text-center text-sm text-default-400 italic">
                    No content entered yet. Switch back to Visual Editor to compose!
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Footer Info: Word count, Character count, Helper Text */}
      <div className="flex flex-wrap items-center justify-between border-t border-default-200 bg-default-50/70 px-3.5 py-1.5 text-[11px] text-default-500">
        <div>
          {helperText ? (
            <span>{helperText}</span>
          ) : (
            <span>Formatting: Headings, Bold, Lists, Hyperlinks, Tables, and Images</span>
          )}
        </div>
        <div className="flex items-center gap-3">
          <span>{wordCount} words</span>
          <span>{charCount} characters</span>
        </div>
      </div>
    </div>
  );
};

export default RichHtmlEditor;
