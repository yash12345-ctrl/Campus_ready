import React, { useState } from 'react';
import './Playground.css';
import { IdeWorkspace } from '../../ide/IdeWorkspace';
import { IdeLanguage } from '../../ide/types';

const STARTERS: Record<IdeLanguage, string> = {
  c: `#include <stdio.h>\n\nint main(void) {\n    printf("Hello from C!\\n");\n    return 0;\n}\n`,
  cpp: `#include <iostream>\nusing namespace std;\n\nint main() {\n    cout << "Hello from C++!" << endl;\n    return 0;\n}\n`,
  java: `public class Main {\n    public static void main(String[] args) {\n        System.out.println("Hello from Java!");\n    }\n}\n`,
  python: `print("Hello from Python!")\n`
};

export const Playground: React.FC = () => {
  const [lang, setLang] = useState<IdeLanguage>('c');
  const [code, setCode] = useState(STARTERS.c);

  const handleLangChange = (newLang: IdeLanguage) => {
    setLang(newLang);
    setCode(STARTERS[newLang] || '');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div className="card" style={{ padding: '16px 20px' }}>
        <h1 style={{ margin: 0, fontSize: '22px' }}>Code Playground</h1>
        <p style={{ color: 'var(--muted)', margin: '4px 0 0', fontSize: '13.5px' }}>
          Write, compile, and interact with C, C++, Java, and Python in a live terminal.
        </p>
      </div>

      <IdeWorkspace
        sourceCode={code}
        lang={lang}
        onCodeChange={setCode}
        onLangChange={handleLangChange}
        onReset={() => setCode(STARTERS[lang])}
      />
    </div>
  );
};
