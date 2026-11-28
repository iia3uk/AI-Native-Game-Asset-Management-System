using UnityEditor;
using UnityEditor.Animations;
using UnityEngine;

internal static class BundleFixtureSkinClips
{
    public static string[] Attach(GameObject avatar, string root)
    {
        var target = "Pelvis/SpineOffset/Spine/Head";
        var arm = "Pelvis/SpineOffset/Spine/Arm";
        var first = new AnimationClip { name = "SkinReach", legacy = true, frameRate = 30 };
        first.SetCurve(target, typeof(Transform), "localPosition.x",
            new AnimationCurve(new Keyframe(0, 0, 0, 4), new Keyframe(.375f, 1.5f, 4, -2), new Keyframe(1.375f, 0, -2, 0)));
        first.SetCurve(target, typeof(Transform), "localPosition.y", AnimationCurve.Constant(0, 1.375f, .5f));
        first.SetCurve(target, typeof(Transform), "localPosition.z", AnimationCurve.Linear(0, 0, 1.375f, .25f));
        var q1 = Quaternion.Euler(0, 0, 30);
        var q2 = Quaternion.Euler(0, 60, 30);
        for (var axis = 0; axis < 4; axis++)
            first.SetCurve(arm, typeof(Transform), "localRotation." + "xyzw"[axis],
                new AnimationCurve(new Keyframe(0, q1[axis]), new Keyframe(1.375f, q2[axis])));
        first.EnsureQuaternionContinuity();
        var path1 = root + "/SkinReach.anim";
        AssetDatabase.CreateAsset(first, path1);
        var animation = avatar.AddComponent<Animation>();
        animation.AddClip(first, first.name);
        animation.clip = first;

        var second = new AnimationClip { name = "SkinPulse", frameRate = 20 };
        second.SetCurve(target, typeof(Transform), "localScale.x", AnimationCurve.Linear(0, 1, .6f, 1.5f));
        second.SetCurve(target, typeof(Transform), "localScale.y", AnimationCurve.Constant(0, .6f, 1));
        second.SetCurve(target, typeof(Transform), "localScale.z", AnimationCurve.Linear(0, 1, .6f, .75f));
        var path2 = root + "/SkinPulse.anim";
        AssetDatabase.CreateAsset(second, path2);
        var controller = AnimatorController.CreateAnimatorControllerAtPath(root + "/SkinMotion.controller");
        controller.AddMotion(second);
        avatar.AddComponent<Animator>().runtimeAnimatorController = controller;
        return new[] { path1, path2 };
    }
}
