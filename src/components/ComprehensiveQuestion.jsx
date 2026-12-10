import { ANSWER_FIELDS, getVocabFields } from '../utils/vocabHelper';

export default function ComprehensiveQuestion({ question, index, onChange, isLast }) {
  const { labels } = getVocabFields(question.originalVocab);
  return <fieldset className="comprehensive-inputs">
    <legend className="visually-hidden">Ba đáp án cho câu {index + 1}: {question.questionText}</legend>
    {ANSWER_FIELDS.map((field, fieldIndex) => {
      const id = `comprehensive-${index}-${field}`;
      return <div key={field}>
        <label htmlFor={id}>{labels[field]}</label>
        <input id={id} enterKeyHint={isLast && fieldIndex === ANSWER_FIELDS.length - 1 ? 'done' : 'next'}
          className="form-control" type="text" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false}
          lang={field === 'hiragana' ? question.originalVocab.language : 'vi'}
          value={question.userAnswer[field] || ''} onChange={(event) => onChange(field, event.target.value)}
        />
      </div>;
    })}
    <p className="small text-secondary mb-0">Giữ dấu tiếng Việt, Kana và thanh điệu. Enter chuyển ô; bài chỉ được nộp khi bạn xác nhận.</p>
  </fieldset>;
}
