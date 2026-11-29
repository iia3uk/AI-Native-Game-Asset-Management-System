import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export async function addDemoScene(root, report) {
  const objects = new Map(report.native.objects.map(object => [object.sourceId, object]))
  const byName = new Map(report.entries.map(entry => [entry.source.name, objects.get(entry.source.id)]))
  const address = (name, type) => 'demo:/' + name + '#' + type
  const mascot = JSON.stringify(address('mascot', 'model'))
  const animation = JSON.stringify(byName.get('Mascot.glb').defaultAnimation)
  const instances = [
    ['panel', 'Panel.gltf', 106, 150],
    ['mascot', 'Mascot.glb', 240, 150],
    ['checker', 'Checker.png', 374, 150],
    ['tone', 'Tone.wav', 0, 0],
  ].map(([name, filename, x, y]) => 'instances { id: "' + name + '" prototype: "/' +
    byName.get(filename).prototype + '" position { x: ' + x + ' y: ' + y + ' } }')
  const demo = join(root, 'demo')
  await mkdir(demo)
  const files = {
    'game.project': '[project]\ntitle = Defold Asset Viewer Demo\n[bootstrap]\nmain_collection = /demo/demo.collectionc\n' +
      '[input]\ngame_binding = /demo/demo.input_bindingc\n[display]\nwidth = 480\nheight = 300\n[physics]\ntype = 2D\n',
    'demo/demo.input_binding': '',
    'demo/demo.collection': 'name: "demo"\n' + instances.join('\n') +
      '\ninstances { id: "controller" prototype: "/demo/controller.go" }\n' +
      // Include the unchanged generated collection so Bob compiles the normal export too.
      'collection_instances { id: "export" collection: "/' + report.native.collection +
      '" position { x: -20000 y: -20000 } }\n',
    'demo/controller.go': 'components { id: "script" component: "/demo/controller.script" }\n' +
      'components { id: "tiles" component: "/demo/checker.sprite" position { x: 374 y: 65 } }\n',
    'demo/checker.sprite': 'default_animation: "Checker"\ntextures { sampler: "tex0" texture: "/' +
      byName.get('Checker.png').atlas + '" }\n',
    'demo/controller.script': 'function init(self)\n' +
      '    local mascot = ' + mascot + '\n' +
      '    model.play_anim(mascot, ' + animation + ', go.PLAYBACK_LOOP_FORWARD)\n' +
      '    sound.play("' + address('tone', 'sound') + '")\n' +
      '    timer.delay(0.25, false, function()\n' +
      '        assert(go.get(mascot, "animation") == hash(' + animation + '))\n' +
      '        local head = model.get_go(mascot, "Head")\n' +
      '        assert(math.abs(go.get_rotation(head).z) > 0.05, "Head bone did not animate")\n' +
      '        print("DEFOLD_ASSET_VIEWER_READY")\n' +
      '        if sys.get_config_int("asset_viewer.smoke", 0) == 1 then msg.post("@system:", "exit", {code = 0}) end\n' +
      '    end)\nend\n',
  }
  await Promise.all(Object.entries(files).map(([name, value]) => writeFile(join(root, name), value, { flag: 'wx' })))
}
