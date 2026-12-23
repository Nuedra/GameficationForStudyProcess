import { achievementIcons, achievementIconGroups } from '../components/achievementIcons';

export const iconPreview = {
    title: 'Иконки достижений',
    description: 'Наведите курсор на значок, чтобы увидеть его группу и ключ.',
    dialect: '',
    xml: `<graph>
    <canvas width="920" height="${35 + Math.ceil(achievementIcons.length / 6) * 125}"/>
    <background><fill color="#fafbff"/></background>
    ${achievementIcons.map(({ id, group, title }, i) => `
    <node id="${id}" icon="${id}" type="circle" label="${title}">
        <geometry x="${85 + (i % 6) * 150}" y="${80 + Math.floor(i / 6) * 125}" radius="52"/>
        <status state="earned"/>
        <description>${achievementIconGroups[group]} · ${id}</description>
    </node>`).join('')}
    </graph>`
};

const waveNodes = [
    ['start', 'Старт', 'lab-start', 80, 230, 'earned'],
    ['first', 'Первое появление', 'attendance-first', 270, 125, 'earned'],
    ['regular', 'Уверенный слушатель', 'attendance-regular', 460, 125, 'earned'],
    ['perfect', 'Образцовый студент', 'attendance-perfect', 650, 125, 'earned'],
    ['code', 'Первый коммит', 'lab-code', 270, 335, 'earned'],
    ['half', 'Полпути пройдено!', 'lab-progress', 460, 335, 'available'],
    ['master', 'Лабораторный ветеран', 'lab-master', 650, 335, 'locked'],
    ['end', 'Итоги', 'universal-graduate', 840, 230, 'available']
] as const;

export const wavePreview = {
    title: 'Волны достижений',
    description: 'Наведите на календарь со звездой. Для второй волны выберите «Достижимость» и нажмите на колбу слева.',
    dialect: '',
    xml: `<graph>
    <canvas width="920" height="460"/>
    <background><fill color="#fafbff"/></background>
    ${waveNodes.map(([id, label, icon, x, y, state]) => `
    <node id="${id}" type="circle" label="${label}" icon="${icon}" rarity="rare">
        <geometry x="${x}" y="${y}" radius="40"/>
        <status state="${state}" ${id === 'perfect' ? 'pendingAwardId="preview-perfect"' : ''}/>
    </node>`).join('')}
    ${[[0,1],[1,2],[2,3],[3,7],[0,4],[4,5],[5,6],[6,7]].map(([i, j]) => {
        const [from,,, x, y, sourceState] = waveNodes[i];
        const [to,,, endX, endY, state] = waveNodes[j];
        const ratio = 40 / Math.hypot(endX - x, endY - y);
        const dx = (endX - x) * ratio, dy = (endY - y) * ratio;
        return `<edge id="${from}-${to}" source="${from}" target="${to}" type="line" endArrow="triangle">
            <geometry startX="${x+dx}" startY="${y+dy}" endX="${endX-dx}" endY="${endY-dy}"/>
            <status state="${sourceState === 'earned' ? state : 'locked'}"/>
            <edgeStyle lineWidth="3"/>
        </edge>`;
    }).join('')}
    </graph>`
};

const rarities = ['common', 'rare', 'epic', 'legendary'];
export const coursePreview = {
    title: 'Получение достижения',
    description: 'Наведите на каждую из четырёх наград. После последней появится кубок курса.',
    dialect: '',
    xml: `<graph>
    <canvas width="920" height="520"/>
    <background><fill color="#fafbff"/></background>
    ${rarities.map((rarity, i) => `
    <node id="${rarity}" icon="${['attendance-regular', 'lab-good', 'activity-idea', 'test-perfect'][i]}" type="circle" label="${['Обычное', 'Редкое', 'Эпическое', 'Легендарное'][i]}" rarity="${rarity}">
        <geometry x="${130 + i * 220}" y="260" radius="46"/>
        <status state="earned" pendingAwardId="preview-${rarity}"/>
        <labelSettings font="14px Arial" color="white"/>
    </node>`).join('')}
    ${rarities.slice(1).map((rarity, i) => `
    <edge id="to-${rarity}" type="line" source="${rarities[i]}" target="${rarity}" endArrow="triangle">
        <geometry startX="${176 + i * 220}" startY="260" endX="${304 + i * 220}" endY="260"/>
        <status state="earned"/>
        <edgeStyle lineWidth="3"/>
    </edge>`).join('')}
    </graph>`
};

export const previewExamples = [
    { title: 'Достижения NIR', xml: '', dialect: '', description: '' },
    iconPreview,
    wavePreview,
    {
        title: 'Статусы и анимация',
        description: 'У новой вершины видны искры. Скрытая вершина исключена из графа.',
        dialect: ``,
        xml: `<graph>
  <canvas width="800" height="420"/>

  <node id="flag_new" type="circle" label="new">
    <geometry x="150" y="190" radius="44"/>
    <status flag="new"/>
    <reaction type="celebration"/>
    <animation type="celebration"/>
    <background color="#1976d2"/>
    <labelSettings font="bold 15px Arial" color="white"/>
  </node>

  <node id="flag_achived" type="circle" label="achived">
    <geometry x="330" y="190" radius="44"/>
    <status flag="achived"/>
    <background color="#2e7d32"/>
    <labelSettings font="bold 15px Arial" color="white"/>
  </node>

  <node id="flag_available" type="circle" label="available">
    <geometry x="510" y="190" radius="44"/>
    <status flag="available"/>
    <background color="#f9a825"/>
    <labelSettings font="bold 14px Arial" color="white"/>
  </node>

  <node id="flag_hidden" type="circle" label="hidden">
    <geometry x="690" y="190" radius="44"/>
    <status flag="hidden"/>
    <background color="#6a1b9a"/>
    <labelSettings font="bold 15px Arial" color="white"/>
  </node>
</graph>`
    },
    {
        title: 'Подсветка соседей',
        description: 'Зелёный контур отмечает ближайших соседей, голубой — второй уровень.',
        dialect: `<dialect name="neighborhood">
  <Nodes>
    <allowedNode type="milestone">
      <basedOnType type="circle"/>
      <statusSettings allowedStates="new,achived,available,hidden" defaultState="available"/>
      <neighborhoodRule triggerState="new"
                        displayMode="focus-second-hop"
                        focusAnimation="pulse"
                        neighborColor="#43a047"
                        neighborAnimation="pulse"
                        secondHopColor="#29b6f6"
                        secondHopAnimation="pulse"
                        otherColor="#b0bec5"/>
    </allowedNode>
    <allowedNode type="step">
      <basedOnType type="circle"/>
      <statusSettings allowedStates="new,achived,available,hidden" defaultState="available"/>
    </allowedNode>
  </Nodes>
  <Edges>
    <allowedEdge type="line"/>
  </Edges>
  <Arrowheads>
    <allowedArrowhead type="none"/>
    <allowedArrowhead type="triangle"/>
  </Arrowheads>
</dialect>`,
        xml: `<graph dialect="neighborhood">
  <canvas width="900" height="520"/>

  <node id="center" type="milestone" label="new">
    <geometry x="450" y="250" radius="46"/>
    <status flag="new"/>
    <background color="#1565c0"/>
    <labelSettings font="bold 15px Arial" color="white"/>
  </node>

  <node id="n1" type="step" label="1 hop">
    <geometry x="260" y="170" radius="36"/>
    <status flag="available"/>
    <background color="#78909c"/>
    <labelSettings font="bold 13px Arial" color="white"/>
  </node>

  <node id="n2" type="step" label="1 hop">
    <geometry x="640" y="170" radius="36"/>
    <status flag="available"/>
    <background color="#78909c"/>
    <labelSettings font="bold 13px Arial" color="white"/>
  </node>

  <node id="n3" type="step" label="1 hop">
    <geometry x="450" y="405" radius="36"/>
    <status flag="available"/>
    <background color="#78909c"/>
    <labelSettings font="bold 13px Arial" color="white"/>
  </node>

  <node id="s1" type="step" label="2 hop">
    <geometry x="120" y="115" radius="32"/>
    <status flag="available"/>
    <background color="#78909c"/>
    <labelSettings font="bold 12px Arial" color="white"/>
  </node>

  <node id="s2" type="step" label="2 hop">
    <geometry x="780" y="115" radius="32"/>
    <status flag="available"/>
    <background color="#78909c"/>
    <labelSettings font="bold 12px Arial" color="white"/>
  </node>

  <node id="other" type="step" label="other">
    <geometry x="785" y="410" radius="32"/>
    <status flag="available"/>
    <background color="#78909c"/>
    <labelSettings font="bold 12px Arial" color="white"/>
  </node>

  <edge id="e_center_n1" type="line" sourceNodeId="center" targetNodeId="n1">
    <geometry startX="415" startY="235" endX="290" endY="185"/>
    <background color="#455a64"/>
  </edge>

  <edge id="e_center_n2" type="line" sourceNodeId="center" targetNodeId="n2">
    <geometry startX="485" startY="235" endX="610" endY="185"/>
    <background color="#455a64"/>
  </edge>

  <edge id="e_center_n3" type="line" sourceNodeId="center" targetNodeId="n3">
    <geometry startX="450" startY="296" endX="450" endY="369"/>
    <background color="#455a64"/>
  </edge>

  <edge id="e_n1_s1" type="line" sourceNodeId="n1" targetNodeId="s1">
    <geometry startX="228" startY="157" endX="150" endY="128"/>
    <background color="#455a64"/>
  </edge>

  <edge id="e_n2_s2" type="line" sourceNodeId="n2" targetNodeId="s2">
    <geometry startX="672" startY="157" endX="750" endY="128"/>
    <background color="#455a64"/>
  </edge>
</graph>`
    },
    {
        title: 'Направленные связи',
        description: 'Зелёным выделены вершины, до которых можно дойти от старта по стрелкам.',
        dialect: `<dialect name="reachability">
  <Nodes>
    <allowedNode type="start">
      <basedOnType type="circle"/>
      <reachabilitySettings display="gray"/>
    </allowedNode>
    <allowedNode type="step">
      <basedOnType type="circle"/>
      <reachabilitySettings display="gray"/>
    </allowedNode>
    <allowedNode type="blocked">
      <basedOnType type="circle"/>
      <reachabilitySettings display="red-gray" color="#b85c5c"/>
    </allowedNode>
    <allowedNode type="secret">
      <basedOnType type="circle"/>
      <reachabilitySettings display="hidden"/>
    </allowedNode>
  </Nodes>
  <Edges>
    <allowedEdge type="line"/>
  </Edges>
  <Arrowheads>
    <allowedArrowhead type="none"/>
    <allowedArrowhead type="triangle"/>
  </Arrowheads>
</dialect>`,
        xml: `<graph dialect="reachability">
  <canvas width="900" height="560"/>
  <reachability from="start"
                respectDirection="true"
                reachableColor="#2e7d32"
                startColor="#1b5e20"
                reachableAnimation="pulse"
                unreachableDisplay="gray"/>

  <node id="start" type="start" label="start">
    <geometry x="100" y="260" radius="38"/>
    <status flag="achived"/>
    <background color="#2e7d32"/>
    <labelSettings font="bold 13px Arial" color="white"/>
  </node>

  <node id="a" type="step" label="A ok">
    <geometry x="260" y="260" radius="34"/>
    <status flag="achived"/>
    <background color="#1976d2"/>
    <labelSettings font="bold 13px Arial" color="white"/>
  </node>

  <node id="b" type="step" label="B ok">
    <geometry x="420" y="260" radius="34"/>
    <status flag="achived"/>
    <background color="#1976d2"/>
    <labelSettings font="bold 13px Arial" color="white"/>
  </node>

  <node id="c" type="step" label="C ok">
    <geometry x="580" y="260" radius="34"/>
    <status flag="achived"/>
    <background color="#1976d2"/>
    <labelSettings font="bold 13px Arial" color="white"/>
  </node>

  <node id="against" type="step" label="against">
    <geometry x="760" y="150" radius="38"/>
    <status flag="achived"/>
    <background color="#00897b"/>
    <labelSettings font="bold 12px Arial" color="white"/>
  </node>

  <node id="blocked" type="blocked" label="red-gray">
    <geometry x="760" y="365" radius="38"/>
    <status flag="achived"/>
    <background color="#ef6c00"/>
    <labelSettings font="bold 11px Arial" color="white"/>
  </node>

  <node id="gray" type="step" label="gray">
    <geometry x="580" y="430" radius="34"/>
    <status flag="achived"/>
    <background color="#1976d2"/>
    <labelSettings font="bold 12px Arial" color="white"/>
  </node>

  <node id="secret" type="secret" label="hidden">
    <geometry x="420" y="430" radius="34"/>
    <status flag="achived"/>
    <background color="#6a1b9a"/>
    <labelSettings font="bold 12px Arial" color="white"/>
  </node>

  <edge id="e_start_a" type="line" sourceNodeId="start" targetNodeId="a" direction="forward" endArrow="triangle">
    <geometry startX="138" startY="260" endX="226" endY="260"/>
    <background color="#455a64"/>
  </edge>

  <edge id="e_a_b" type="line" sourceNodeId="a" targetNodeId="b" direction="forward" endArrow="triangle">
    <geometry startX="294" startY="260" endX="386" endY="260"/>
    <background color="#455a64"/>
  </edge>

  <edge id="e_b_c" type="line" sourceNodeId="b" targetNodeId="c" direction="forward" endArrow="triangle">
    <geometry startX="454" startY="260" endX="546" endY="260"/>
    <background color="#455a64"/>
  </edge>

  <edge id="e_against_c" type="line" sourceNodeId="against" targetNodeId="c" direction="forward" endArrow="triangle">
    <geometry startX="730" startY="170" endX="610" endY="242"/>
    <background color="#455a64"/>
  </edge>

  <edge id="e_blocked_gray" type="line" sourceNodeId="blocked" targetNodeId="gray" direction="forward" endArrow="triangle">
    <geometry startX="725" startY="380" endX="612" endY="420"/>
    <background color="#455a64"/>
  </edge>

  <edge id="e_gray_secret" type="line" sourceNodeId="gray" targetNodeId="secret" direction="forward" endArrow="triangle">
    <geometry startX="546" startY="430" endX="454" endY="430"/>
    <background color="#455a64"/>
  </edge>
</graph>`
    },
    coursePreview,
];
