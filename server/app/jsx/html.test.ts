import type {
  Node,
  Raw,
  Fragment,
  JSXFragment,
  Component,
  Element,
} from './types'
import type { HTMLStream } from './stream'
import { getContextLanguage, Context } from '../context.js'
import { writeNode, parseSelector } from './html.js'
import { expect } from 'chai'
import { mapArray } from '../components/fragment.js'
import { Locale } from '../components/locale.js'
import { config } from '../../config.js'

describe('writeNode', () => {
  let context!: Context
  let stream!: HTMLStream
  let output!: string
  beforeEach(() => {
    context = { type: 'static', language: 'en' }
    output = ''
    stream = {
      write(chunk) {
        output += chunk
      },
      flush() {},
    }
  })

  before(() => {
    config.remind_fragment_expression = false
  })
  after(() => {
    config.remind_fragment_expression = true
  })

  function test<T extends Node>(
    type: string,
    node: T,
    html: string,
    error_or_flag?: Error | 'skip',
  ) {
    let skip = error_or_flag === 'skip'
    let error = error_or_flag instanceof Error ? error_or_flag : undefined
    let t = skip ? it.skip : it
    t(`should serialize ${type} to HTML`, () => {
      let log = console.error
      if (error) {
        console.error = () => {}
      }

      writeNode(stream, node, context)

      if (error) {
        console.error = log
      }

      expect(minifyHTML(output)).to.equal(minifyHTML(html))
    })
  }

  describe('Literal', () => {
    test<string>('string', 'apple', 'apple')
    test<number>('number', 42, '42')
    test<null>('null', null, '')
    test<undefined>('undefined', undefined, '')
    test<false>('false', false, '')
    test<true>('true', true, '')
  })

  describe('Raw', () => {
    let script = /* html */ `<script>alert("hello")</script>`
    let style = /* html */ `<style>body { background-color: red; }</style>`
    let html = /* html */ `<div style="font-weight: bold;">Hello, world!</div>`
    let json = /* html */ `{"id": 123, "name": "John"}`

    test<Raw>('script', ['raw', script], script)
    test<Raw>('style', ['raw', style], style)
    test<Raw>('html', ['raw', html], html)
    test<Raw>('json', ['raw', json], json)
  })

  describe('Fragment', () => {
    test<Fragment>('empty', [[]], '')
    test<Fragment>('1 element', [['apple']], 'apple')
    test<Fragment>('2 elements', [['pine', 'apple']], 'pineapple')
    test<Fragment>(
      '3 elements',
      [['pine', 'apple', ' juice']],
      'pineapple juice',
    )
    test<Fragment>(
      '3+ elements',
      [['pine', 'apple', ' juice', ' bottle']],
      'pineapple juice bottle',
    )
  })

  describe('JSXFragment', () => {
    test<JSXFragment>('empty', [undefined, null, []], '')
    test<JSXFragment>('1 element', [undefined, null, ['apple']], 'apple')
    test<JSXFragment>(
      '2 elements',
      [undefined, null, ['pine', 'apple']],
      'pineapple',
    )
    test<JSXFragment>(
      '3 elements',
      [undefined, null, ['pine', 'apple', ' juice']],
      'pineapple juice',
    )
    test<JSXFragment>(
      '3+ elements',
      [undefined, null, ['pine', 'apple', ' juice', ' bottle']],
      'pineapple juice bottle',
    )
  })

  describe('Component', () => {
    function Component_no_attr(): Node {
      return ['div', {}, ['Hello, world!']]
    }

    function Component_with_attr(attrs: { name?: string }): Node {
      return ['div', {}, [`Hello, ${attrs.name}!`]]
    }

    function Component_with_context(attrs: {}, context: Context): Node {
      let lang = getContextLanguage(context)
      return ['div', {}, [`language: ${lang}`]]
    }

    test<Component>(
      'no attrs',
      [Component_no_attr],
      /* html */ `<div>Hello, world!</div>`,
    )

    test<Component<object>>(
      'with attrs',
      [Component_with_attr, { name: 'Alice' }],
      /* html */ `<div>Hello, Alice!</div>`,
    )

    test<Component<object>>(
      'with context',
      [Component_with_context],
      /* html */ `<div>language: en</div>`,
    )
  })

  describe('Element', () => {
    test<Element>(
      'with attrs and children',
      [
        'ul#popularList.article-list',
        { style: 'padding: 0; margin: 0; list-style: none;' },
        [
          [
            'li',
            { class: 'article-item' },
            [['span.article-title', undefined, ['Article 1']]],
          ],
          [
            'li',
            { class: 'article-item' },
            [['span.article-title', undefined, ['Article 2']]],
          ],
          [
            'li',
            { class: 'article-item' },
            [['span.article-title', undefined, ['Article 3']]],
          ],
        ],
      ],
      /* html */ `
    <ul id="popularList" class="article-list" style="padding: 0; margin: 0; list-style: none;">
      <li class="article-item">
        <span class="article-title">Article 1</span>
      </li>
      <li class="article-item">
        <span class="article-title">Article 2</span>
      </li>
      <li class="article-item">
        <span class="article-title">Article 3</span>
      </li>
    </ul>`,
    )

    test<Element>(
      'with attrs, no children',
      ['h1.article-title', { style: 'text-align: center' }],
      /* html */ `<h1 class="article-title" style="text-align: center"></h1>`,
    )

    test<Element>(
      'without attrs nor children',
      ['h1.article-title'],
      /* html */ `<h1 class="article-title"></h1>`,
    )

    // the class list follows the selector's #id/[name=value] segments, unless the
    // attrs object has its own class, in which case the two are merged into it
    test<Element>(
      'with [name=value] syntax in selector',
      [
        'section#mainSection.highlight[data-id="12"]',
        { style: 'text-align: center' },
      ],
      /* html */ `<section id="mainSection" data-id="12" class="highlight" style="text-align: center"></section>`,
    )

    test<Element>(
      'with boolean attr and quote inside attr value in selector',
      ["input[disabled][title='a\"b']"],
      /* html */ `<input disabled title='a"b'>`,
    )

    // NOTE: [Locale, variants] must be resolved, not stringified
    let localeClass = [
      'div',
      { class: [Locale, { en: 'x', zh_hk: 'x', zh_cn: 'x' }] },
      ['x'],
    ] as unknown as Element
    test<Element>(
      'with Locale in attrs class',
      localeClass,
      /* html */ `<div class="x">x</div>`,
    )

    test<Element>(
      'with quote inside attrs class',
      ['div', { class: 'a"b' }],
      /* html */ `<div class="a&quot;b"></div>`,
    )

    // NOTE: the selector's classes come first, then the attrs class is appended
    test<Element>(
      'with selector class and attrs class',
      ['div.a', { class: 'b' }, ['x']],
      /* html */ `<div class="a b">x</div>`,
    )

    // One case is enough: writeElement calls parseSelector outside its try/catch,
    // so the parser's TypeError propagates instead of becoming an error box.
    let malformedSelector = 'div[data-id="12"'
    it(`should throw on malformed selector ${malformedSelector}`, () => {
      expect(() =>
        writeNode(stream, [malformedSelector] as Element, context),
      ).to.throw(TypeError)
    })

    // NOTE: this pins intended behaviour and currently FAILS: writeElement does
    // `attrs.class += ' ' + classList.join(' ')`, mutating the input node, so the
    // second render emits class="b a a" instead of class="b a".
    it('should render the same node twice identically', () => {
      let node: Element = ['div.a', { class: 'b' }, ['x']]
      let outputs: string[] = []
      for (let i = 0; i < 2; i++) {
        let renderOutput = ''
        let renderStream: HTMLStream = {
          write(chunk) {
            renderOutput += chunk
          },
          flush() {},
        }
        writeNode(renderStream, node, context)
        outputs.push(renderOutput)
      }
      expect(outputs[1]).to.equal(outputs[0])
    })
  })

  describe('NodeList (fallback)', () => {
    function testArray(
      name: string,
      array: Node[],
      args: {
        mapArray: string
        arrayMap: string
      },
    ) {
      describe(name, () => {
        test(
          'using mapArray',
          mapArray(array, item => item),
          args.mapArray,
        )
        test(
          'using array.map',
          // @ts-expect-error
          array.map(item => item),
          args.arrayMap,
        )
      })
    }

    testArray('empty array', [], {
      mapArray: '',
      arrayMap: '',
    })

    testArray('1-element string array (conflict with Element)', ['apple'], {
      mapArray: 'apple',
      // NodeList in this case will be recognized as Element expression
      arrayMap: '<apple></apple>',
    })

    testArray('2-elements string array', ['pine', 'apple'], {
      mapArray: 'pineapple',
      // NodeList in this case can be recognized, since the tuple[1] of Element won't be string
      arrayMap: 'pineapple',
    })

    testArray('1-element number array', [12], {
      mapArray: '12',
      // NodeList in this case will be recognized, since the tuple[0] of Element must be string
      arrayMap: '12',
    })

    testArray('2-elements number array', [12, 34], {
      mapArray: '1234',
      // NodeList in this case will be recognized
      arrayMap: '1234',
    })

    testArray('3-elements string array', ['div', 'input', 'button'], {
      mapArray: 'div' + 'input' + 'button',
      // array[1] is a string, so it is neither Element nor JSXFragment
      arrayMap: 'div' + 'input' + 'button',
    })

    // Arity boundaries of the dispatch. Each expression type is matched by array
    // length, and the out-of-range forms fall through to the NodeList branch.
    // A single expression is a tuple, so testArray() does not apply here: its
    // mapArray() variant would wrap the tuple as a list of its own items.
    describe('arity boundary', () => {
      test<JSXFragment>(
        'JSXFragment in range (length 3)',
        [undefined, null, [1, 2]],
        '12',
      )

      // NOTE: current behaviour - length 4 cannot be a JSXFragment, so it silently
      // degrades to a NodeList instead of throwing
      let longFragment = [undefined, null, [1, 2], 3] as unknown as Node
      test('JSXFragment out of range (length 4)', longFragment, '123')

      test<Element>(
        'Element in range (length 3)',
        ['div', {}, [1]],
        `<div>1</div>`,
      )

      // NOTE: length 4 cannot be an Element, so the selector is emitted as text
      // before the attrs object throws as an unexpected node type
      let longElement = ['div', {}, [1], 2] as unknown as Node
      it('Element out of range (length 4) should throw', () => {
        expect(() => writeNode(stream, longElement, context)).to.throw(
          TypeError,
          'unexpected node type',
        )
      })

      function Component_children_count(attrs: { children?: Node[] }): Node {
        return ['div', {}, ['x' + (attrs.children?.length ?? 0)]]
      }

      test<Component>(
        'Component in range (length 1)',
        [Component_children_count],
        `<div>x0</div>`,
      )

      test<Component>(
        'Component in range (length 3, children passed as attrs)',
        [Component_children_count, {}, [1]],
        `<div>x1</div>`,
      )

      // NOTE: current behaviour - non-array children are not rendered as text, the
      // throw from writeNodeList is caught by writeElement and shown as an error box
      it('Element with non-array children should render an inline error', () => {
        let log = console.error
        console.error = () => {}
        try {
          // @ts-expect-error children must be an array
          writeNode(stream, ['div', {}, 1], context)
        } finally {
          console.error = log
        }
        expect(minifyHTML(output)).to.equal(
          '<div><p class="error">TypeError: nodeList.forEach is not a function</p></div>',
        )
      })
    })

    testArray(
      '1-element tag name array (conflict with Element)',
      ['textarea'],
      {
        // Fragment children are text, so the tag name is rendered as text
        mapArray: 'textarea',
        // same conflict as ['apple'], with a tag name that really exists
        arrayMap: '<textarea></textarea>',
      },
    )

    testArray('tag name with string in attrs position', ['textarea', 'apple'], {
      // attrs must be {} or undefined, so both items are rendered as text
      mapArray: 'textarea' + 'apple',
      arrayMap: 'textarea' + 'apple',
    })

    describe('mixed array type', () => {
      testArray(
        'attrs cannot be null - distinguish with Element',
        ['apple', null],
        {
          // null will not be rendered
          mapArray: 'apple',
          // attrs must be {} or undefined, not null, so it will not be recognized as Element expression
          arrayMap: 'apple',
        },
      )

      testArray(
        'attrs can be undefined - conflict with Element',
        ['apple', undefined],
        {
          // undefined will not be rendered
          mapArray: 'apple',
          // attrs can be undefined, so it will be recognized as Element expression
          arrayMap: '<apple></apple>',
        },
      )

      testArray('attrs cannot be a number', ['apple', 1], {
        // attrs must be {} or undefined, so both items are rendered as text
        mapArray: 'apple' + 1,
        arrayMap: 'apple' + 1,
      })

      // mapArray should not return {} object
      let element_with_attr = ['pine', { class: 'fruit' }] satisfies Element
      // @ts-expect-error
      mapArray(element_with_attr, item => item)

      // mapArray should not return string[]
      let element_without_attr = [
        'pine',
        undefined,
        ['apple'],
      ] satisfies Element
      // @ts-expect-error
      mapArray(element_without_attr, item => item)
    })

    // The shapes the fallback exists for: an array.map() result passed straight
    // into a node slot. JSX is not available in .ts, so the items below are
    // written as the tuples that <p>{i}</p> and <>{i}</> compile to.
    describe('unwrapped .map() output', () => {
      testArray(
        'element children',
        [1, 2, 3, 4, 5].map(i => ['p', {}, [i]] satisfies Element),
        {
          mapArray: '<p>1</p><p>2</p><p>3</p><p>4</p><p>5</p>',
          arrayMap: '<p>1</p><p>2</p><p>3</p><p>4</p><p>5</p>',
        },
      )

      testArray(
        'fragment children',
        [1, 2, 3, 4, 5].map(i => [undefined, null, [i]] satisfies JSXFragment),
        {
          mapArray: '12345',
          arrayMap: '12345',
        },
      )

      testArray(
        'string children',
        [1, 2, 3, 4, 5].map(i => `${i}`),
        {
          mapArray: '12345',
          arrayMap: '12345',
        },
      )

      testArray(
        'number children',
        [1, 2, 3, 4, 5].map(i => i),
        {
          mapArray: '12345',
          arrayMap: '12345',
        },
      )
    })
  })

  describe('Unexpected Object', () => {
    function testError(type: string, value: object | symbol, message: string) {
      test(
        type,
        // @ts-expect-error
        ['div', {}, [value]],
        /* html */ `<div><p class="error">TypeError: unexpected node type: [${message}]</p></div>`,
        new TypeError(`unexpected node type: [${message}]`),
      )
    }

    // Custom Classes
    class Animal {}
    class Cat extends Animal {}

    testError('Date', new Date(), 'object Date')
    testError('Map', new Map(), 'object Map')
    testError('Set', new Set(), 'object Set')

    testError('plain object', { id: 1, username: 'alice' }, 'object Object')
    testError('class object', new Object(), 'object Object')
    testError('empty object', Object.create(null), 'object Object')

    testError('function', () => () => {}, 'object Function')

    testError('symbol', Symbol.for('apple'), 'object Symbol')

    testError('custom class object', new Animal(), 'object Animal')
    testError('custom class object with inheritance', new Cat(), 'object Cat')
  })
})

describe('parseSelector', () => {
  type Expected = [tagName: string, attrs: string[], classList: string[]]

  // Attrs are compared sorted: HTML attribute order is not semantic, so a
  // harmless change of push order must not turn this table red. The emitted
  // order is pinned by the render-level cases in describe('Element').
  let cases: [selector: string, expected: Expected][] = [
    ['div', ['div', [], []]],
    ['div#main', ['div', ['id="main"'], []]],
    ['div.highlight', ['div', [], ['highlight']]],
    ['div#main.bold.wide', ['div', ['id="main"'], ['bold', 'wide']]],
    ['div[data-id="12"]', ['div', ['data-id="12"'], []]],
    // the source quote style survives verbatim: the parser escapes for the quote
    // style it emits, not for both
    [`div[data-y='2']`, ['div', [`data-y='2'`], []]],
    [`div[title='a"b']`, ['div', [`title='a"b'`], []]],
    // unquoted value normalises to double quotes
    ['div[data-x=12]', ['div', ['data-x="12"'], []]],
    ['div[data-x=""]', ['div', ['data-x=""'], []]],
    ['div[data-x="a]b"]', ['div', ['data-x="a]b"'], []]],
    [
      'a[href="#top"][data-x="a.b"]',
      ['a', ['href="#top"', 'data-x="a.b"'], []],
    ],
    [
      'section#mainSection.highlight[data-id="12"]',
      ['section', ['id="mainSection"', 'data-id="12"'], ['highlight']],
    ],
    // no tag name -> defaults to div, same as a bare `#id` or `.class` in this DSL
    ['#only', ['div', ['id="only"'], []]],
    ['.btn', ['div', [], ['btn']]],
    ['input[disabled]', ['input', ['disabled'], []]],
    // segments are final HTML, so the parser, not writeElement, must escape
    ['div[title="a&b"]', ['div', ['title="a&amp;b"'], []]],
  ]
  for (let [selector, expected] of cases) {
    let [expectedTagName, expectedAttrs, expectedClassList] = expected
    it(`should parse ${selector}`, () => {
      let [tagName, attrs, classList] = parseSelector(selector)
      expect(tagName).to.equal(expectedTagName)
      expect([...attrs].sort()).to.deep.equal([...expectedAttrs].sort())
      expect(classList).to.deep.equal(expectedClassList)
    })
  }

  describe('malformed selector', () => {
    let cases = [
      'div[data-id="12"',
      'div[data-x=]',
      'div[=1]',
      'div>span',
      'div #main',
      'div]',
      'div[data-x="1" bad]',
    ]
    for (let selector of cases) {
      // only the error class is pinned; the message is free to change
      it(`should throw on ${selector}`, () => {
        expect(() => parseSelector(selector)).to.throw(TypeError)
      })
    }
  })
})

function minifyHTML(html: string) {
  let output = ''
  let lines = html.split('\n')
  for (let line of lines) {
    output += line.trim()
  }
  return output
}
